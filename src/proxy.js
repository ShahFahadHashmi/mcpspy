'use strict';

const { spawn } = require('child_process');
const { display } = require('./display');
const { shouldBlock, shouldWarn, loadRules } = require('./rules');
const { getLicenseInfo, getPlan } = require('./license');
const { redactValue } = require('./redact');
const { checkPathSandbox, capToolResponse } = require('./guard');
const { verifyToolPins } = require('./pinning');

let callCounter = 0;
const callLog = [];

/**
 * Extract complete JSON-RPC lines from a rolling buffer, keeping any
 * incomplete trailing fragment for the next chunk.
 */
function parseJsonRpcStream(buffer) {
  const messages = [];
  const lastNewline = buffer.lastIndexOf('\n');
  if (lastNewline === -1) {
    return { messages, remainder: buffer };
  }

  const completePart = buffer.slice(0, lastNewline);
  const remainder = buffer.slice(lastNewline + 1);

  for (const line of completePart.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      messages.push({ raw: trimmed, parsed });
    } catch {
      // Ignore malformed fragments
    }
  }

  return { messages, remainder };
}

function classifyCall(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;

  if (parsed.method === 'tools/call' && parsed.params?.name) {
    return {
      type: 'tool_call',
      name: parsed.params.name,
      args: parsed.params.arguments || {},
      id: parsed.id,
    };
  }

  if (parsed.result?.tools !== undefined && parsed.id !== undefined) {
    return {
      type: 'tools_list_result',
      id: parsed.id,
      tools: parsed.result.tools,
    };
  }

  if (parsed.result?.content !== undefined && parsed.id !== undefined) {
    return {
      type: 'tool_result',
      id: parsed.id,
      content: parsed.result.content,
    };
  }

  if (parsed.method === 'tools/list') {
    return { type: 'tools_list', id: parsed.id };
  }

  if (parsed.method === 'initialize') {
    return { type: 'initialize', client: parsed.params?.clientInfo };
  }

  return { type: 'other', method: parsed.method || 'response' };
}

function getRisk(toolName) {
  const name = (toolName || '').toLowerCase();
  if (/delete|remove|drop|destroy|unlink|rm/.test(name)) return 'danger';
  if (/write|create|update|insert|send|email|post|push|exec|run|execute|shell|bash|cmd/.test(name)) return 'warn';
  return 'safe';
}

async function startProxy(serverCmd, serverArgs, options = {}) {
  const rules = loadRules(options.config);
  const plan = getPlan();
  const license = getLicenseInfo();
  const redactEnabled = options.redact !== false;
  const maxChars = options.maxChars ?? 24000;
  const jailRoot = options.jail ? process.cwd() : null;
  const serverKey = `${serverCmd} ${serverArgs.join(' ')}`.trim();

  const child = spawn(serverCmd, serverArgs, {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let inBuffer = '';
  let outBuffer = '';
  let serverFrozen = false;
  let totalTokens = 0;
  let savedTokens = 0;
  const pendingCalls = new Map();

  display.banner(plan, license?.team);

  // ─── HOST → SERVER (stdin passthrough + intercept) ───────────────
  process.stdin.on('data', (chunk) => {
    inBuffer += chunk.toString();
    const { messages, remainder } = parseJsonRpcStream(inBuffer);
    inBuffer = remainder;

    for (const { raw, parsed } of messages) {
      const info = classifyCall(parsed);

      if (info?.type === 'tool_call') {
        const risk = getRisk(info.name);
        const startTime = Date.now();
        pendingCalls.set(info.id, { name: info.name, risk, startTime, args: info.args });
        callCounter++;

        callLog.push({ id: info.id, name: info.name, risk, startTime });

        if (serverFrozen) {
          display.blocked(info.name, info.args, callCounter);
          process.stdout.write(JSON.stringify({
            jsonrpc: '2.0',
            id: parsed.id,
            error: { code: -32603, message: '[mcpspy] Server frozen due to tool schema tampering' },
          }) + '\n');
          continue;
        }

        const sandbox = checkPathSandbox(info.args, { jailRoot });
        if (sandbox.blocked) {
          display.sandboxBlocked(info.name, sandbox.reason, sandbox.path, callCounter);
          process.stdout.write(JSON.stringify({
            jsonrpc: '2.0',
            id: parsed.id,
            error: { code: -32603, message: `[mcpspy] Blocked by sandbox: ${sandbox.reason}` },
          }) + '\n');
          continue;
        }

        const blocked = shouldBlock(info.name, risk, rules);
        if (blocked) {
          display.blocked(info.name, info.args, callCounter);
          process.stdout.write(JSON.stringify({
            jsonrpc: '2.0',
            id: parsed.id,
            error: { code: -32603, message: `[mcpspy] Tool call blocked by rule: ${info.name}` },
          }) + '\n');
          continue;
        }

        if (shouldWarn(info.name, risk, rules)) {
          display.warning(info.name, info.args, callCounter);
        } else {
          display.callOut(info.name, info.args, risk, callCounter);
        }
      } else if (info?.type === 'initialize') {
        display.clientConnected(info.client);
      }

      child.stdin.write(raw + '\n');
    }
  });

  // ─── SERVER → HOST (stdout passthrough + redaction + token cap) ─
  child.stdout.on('data', (chunk) => {
    outBuffer += chunk.toString();
    const { messages, remainder } = parseJsonRpcStream(outBuffer);
    outBuffer = remainder;

    for (const { raw, parsed } of messages) {
      const info = classifyCall(parsed);
      let outgoingLine = raw;

      if (info?.type === 'tools_list_result') {
        const pinResult = verifyToolPins(serverKey, info.tools);
        if (pinResult.status === 'pinned') {
          display.schemaPinned(pinResult.count);
        } else if (pinResult.status === 'tampered') {
          if (options.strictPin) serverFrozen = true;
          display.schemaTampered(pinResult, options.strictPin);
        }
      }

      if (info?.type === 'tool_result') {
        const pending = pendingCalls.get(info.id);
        let contentForDisplay = info.content;
        let mutated = false;

        if (redactEnabled) {
          const redacted = redactValue(contentForDisplay);
          if (redacted.count > 0) {
            contentForDisplay = redacted.value;
            mutated = true;
            display.redacted(pending?.name || 'tool', redacted.count, redacted.types, callCounter);
          }
        }

        const capped = capToolResponse(contentForDisplay, maxChars);
        totalTokens += capped.estTokens;
        if (capped.truncated) {
          contentForDisplay = capped.content;
          mutated = true;
          savedTokens += capped.savedTokens;
          display.truncated(pending?.name || 'tool', capped.savedTokens, callCounter);
        }

        if (mutated) {
          parsed.result.content = contentForDisplay;
          outgoingLine = JSON.stringify(parsed);
        }

        if (pending) {
          const latency = Date.now() - pending.startTime;
          display.callResult(pending.name, contentForDisplay, pending.risk, latency, callCounter);
          pendingCalls.delete(info.id);

          if (plan === 'personal' || plan === 'team') {
            const { saveLog } = require('./logger');
            saveLog({
              ...pending,
              result: contentForDisplay,
              latency,
              timestamp: new Date().toISOString(),
              plan,
              team: license?.team || null,
            });
          }
        }
      }

      process.stdout.write(outgoingLine + '\n');
    }
  });

  child.stderr.on('data', (chunk) => {
    process.stderr.write(chunk);
  });

  child.on('close', (code) => {
    display.serverClosed(code, callCounter, { totalTokens, savedTokens });
    process.exit(code ?? 0);
  });

  child.on('error', (err) => {
    display.error(`Failed to start MCP server: ${err.message}`);
    process.exit(1);
  });

  process.on('SIGINT', () => child.kill('SIGINT'));
  process.on('SIGTERM', () => child.kill('SIGTERM'));
}

module.exports = { startProxy, parseJsonRpcStream, classifyCall, getRisk };
