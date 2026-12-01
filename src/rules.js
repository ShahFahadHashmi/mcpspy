'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const DEFAULT_RULES = {
  // Block patterns — tool calls matching these are stopped dead
  block: [],
  // Warn patterns — calls are logged with a yellow warning but still forwarded
  warn: ['send_email', 'send_message', 'post_tweet', 'delete', 'drop', 'exec', 'shell', 'bash'],
  // Danger keywords that auto-classify a call as high-risk
  dangerKeywords: ['delete', 'remove', 'drop', 'destroy', 'unlink'],
};

function loadRules(configPath) {
  const defaultPath = path.join(os.homedir(), '.mcpspy', 'rules.json');
  const target = configPath || (fs.existsSync(defaultPath) ? defaultPath : null);

  if (!target) return DEFAULT_RULES;

  try {
    const raw = fs.readFileSync(target, 'utf8');
    const custom = JSON.parse(raw);
    return {
      block: [...(custom.block || [])],
      warn: [...(custom.warn || DEFAULT_RULES.warn)],
      dangerKeywords: [...(custom.dangerKeywords || DEFAULT_RULES.dangerKeywords)],
    };
  } catch {
    return DEFAULT_RULES;
  }
}

function matchesAny(toolName, patterns) {
  const name = (toolName || '').toLowerCase();
  return patterns.some((p) => {
    if (typeof p === 'string') return name.includes(p.toLowerCase());
    if (p instanceof RegExp) return p.test(name);
    return false;
  });
}

function shouldBlock(toolName, risk, rules) {
  if (!rules?.block?.length) return false;
  return matchesAny(toolName, rules.block);
}

function shouldWarn(toolName, risk, rules) {
  if (risk === 'danger') return true;
  if (!rules?.warn?.length) return false;
  return matchesAny(toolName, rules.warn);
}

function writeDefaultConfig() {
  const dir = path.join(os.homedir(), '.mcpspy');
  const file = path.join(dir, 'rules.json');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(file)) {
    fs.writeFileSync(
      file,
      JSON.stringify(
        {
          _comment: 'mcpspy rules — block stops the call, warn highlights it',
          block: [],
          warn: ['send_email', 'send_message', 'post_tweet', 'delete', 'exec', 'shell'],
        },
        null,
        2
      )
    );
    return file;
  }
  return null;
}

module.exports = { loadRules, shouldBlock, shouldWarn, writeDefaultConfig };
