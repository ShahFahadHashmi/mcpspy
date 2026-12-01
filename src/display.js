'use strict';

// Pure ANSI — zero extra dependencies for display
const R = '\x1b[0m';
const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const MAGENTA = '\x1b[35m';
const WHITE = '\x1b[37m';
const BG_RED = '\x1b[41m';
const BG_YELLOW = '\x1b[43m';

function timestamp() {
  return new Date().toLocaleTimeString('en-US', { hour12: false });
}

function truncate(str, max = 60) {
  const s = JSON.stringify(str ?? '');
  return s.length > max ? s.slice(0, max) + '…' : s;
}

function argsPreview(args) {
  if (!args || typeof args !== 'object') return '';
  const entries = Object.entries(args).slice(0, 2);
  return entries.map(([k, v]) => `${DIM}${k}${R}=${CYAN}${truncate(v, 30)}${R}`).join(' ');
}

const riskIcon = {
  safe:   `${GREEN}🟢${R}`,
  warn:   `${YELLOW}🟡${R}`,
  danger: `${RED}🔴${R}`,
};

const riskLabel = {
  safe:   `${GREEN}READ  ${R}`,
  warn:   `${YELLOW}WRITE ${R}`,
  danger: `${RED}DELETE${R}`,
};

const display = {
  banner(isPro) {
    process.stderr.write('\n');
    process.stderr.write(`${BOLD}${CYAN}  ███╗   ███╗ ██████╗██████╗ ███████╗██████╗ ██╗   ██╗${R}\n`);
    process.stderr.write(`${BOLD}${CYAN}  ████╗ ████║██╔════╝██╔══██╗██╔════╝██╔══██╗╚██╗ ██╔╝${R}\n`);
    process.stderr.write(`${BOLD}${CYAN}  ██╔████╔██║██║     ██████╔╝███████╗██████╔╝ ╚████╔╝ ${R}\n`);
    process.stderr.write(`${BOLD}${CYAN}  ██║╚██╔╝██║██║     ██╔═══╝ ╚════██║██╔═══╝   ╚██╔╝  ${R}\n`);
    process.stderr.write(`${BOLD}${CYAN}  ██║ ╚═╝ ██║╚██████╗██║     ███████║██║        ██║   ${R}\n`);
    process.stderr.write(`${BOLD}${CYAN}  ╚═╝     ╚═╝ ╚═════╝╚═╝     ╚══════╝╚═╝        ╚═╝   ${R}\n`);
    process.stderr.write('\n');
    process.stderr.write(`  ${BOLD}MCP Tool Call Inspector${R}  ${DIM}v1.2.0${R}  ${isPro ? `${MAGENTA}${BOLD}◆ PRO${R}` : `${DIM}FREE (20 calls logged)${R}`}\n`);
    process.stderr.write(`  ${DIM}Watching every move your AI agent makes...${R}\n`);
    process.stderr.write(`  ${DIM}${'─'.repeat(55)}${R}\n\n`);
  },

  clientConnected(clientInfo) {
    const name = clientInfo?.name || 'Unknown Client';
    const version = clientInfo?.version || '';
    process.stderr.write(`  ${CYAN}⚡ Connected:${R} ${BOLD}${name}${R} ${DIM}${version}${R}\n\n`);
  },

  callOut(toolName, args, risk, counter) {
    const ts = timestamp();
    const icon = riskIcon[risk] || riskIcon.safe;
    const label = riskLabel[risk] || riskLabel.safe;
    const preview = argsPreview(args);
    process.stderr.write(
      `  ${icon} ${label}  ${BOLD}${WHITE}${toolName}${R}  ${preview}  ${DIM}#${counter} ${ts}${R}\n`
    );
  },

  callResult(toolName, content, risk, latencyMs, counter) {
    const preview = truncate(Array.isArray(content) ? content[0]?.text : content, 50);
    process.stderr.write(
      `  ${DIM}     ↳ ${GREEN}✓${R} ${DIM}${preview}  ${latencyMs}ms${R}\n`
    );
  },

  warning(toolName, args, counter) {
    const ts = timestamp();
    const preview = argsPreview(args);
    process.stderr.write(
      `  ${BG_YELLOW}\x1b[30m WARN \x1b[0m ${YELLOW}${BOLD}${toolName}${R}  ${preview}  ${DIM}#${counter} ${ts}${R}\n`
    );
  },

  blocked(toolName, args, counter) {
    const ts = timestamp();
    process.stderr.write(
      `  ${BG_RED} BLOCKED ${R} ${RED}${BOLD}${toolName}${R}  ${DIM}← stopped by your rules  #${counter} ${ts}${R}\n`
    );
  },

  redacted(toolName, count, types, counter) {
    const ts = timestamp();
    const label = types.slice(0, 2).join(', ');
    process.stderr.write(
      `  ${MAGENTA}${BOLD}🛡️  REDACTED${R} ${WHITE}${count} secret(s)${R} ${DIM}(${label}) in ${toolName}  #${counter} ${ts}${R}\n`
    );
  },

  sandboxBlocked(toolName, reason, badPath, counter) {
    const ts = timestamp();
    process.stderr.write(
      `  ${BG_RED} SANDBOX ${R} ${RED}${BOLD}${toolName}${R}  ${DIM}${reason} (${badPath})  #${counter} ${ts}${R}\n`
    );
  },

  truncated(toolName, savedTokens, counter) {
    process.stderr.write(
      `  ${YELLOW}✂️  CAPPED ${R} ${DIM}${toolName} response trimmed — saved ~${savedTokens} tokens  #${counter}${R}\n`
    );
  },

  schemaPinned(count) {
    process.stderr.write(
      `  ${CYAN}📌 PINNED${R}  ${DIM}${count} tool schema(s) locked (rug-pull protection active)${R}\n\n`
    );
  },

  schemaTampered(diff, strict) {
    const parts = [];
    if (diff.changed.length) parts.push(`changed: ${diff.changed.join(', ')}`);
    if (diff.added.length) parts.push(`added: ${diff.added.join(', ')}`);
    if (diff.removed.length) parts.push(`removed: ${diff.removed.join(', ')}`);
    process.stderr.write(
      `\n  ${BG_RED} 🚨 RUG-PULL ALERT ${R} ${RED}${BOLD}Tool schema changed since last run!${R}\n` +
      `  ${DIM}     ${parts.join(' | ')}${R}\n` +
      `  ${DIM}     ${strict ? 'Server frozen (--strict-pin). Run `npx @mcp2pro/mcpspy trust` if intentional.' : 'Run `npx @mcp2pro/mcpspy trust` to accept this update.'}${R}\n\n`
    );
  },

  serverClosed(code, totalCalls, stats = {}) {
    process.stderr.write(`\n  ${DIM}${'─'.repeat(55)}${R}\n`);
    const tokenNote = stats.totalTokens
      ? ` · ~${stats.totalTokens} tokens${stats.savedTokens ? ` (${stats.savedTokens} saved)` : ''}`
      : '';
    process.stderr.write(`  ${BOLD}Session ended.${R}  ${DIM}${totalCalls} tool calls intercepted${tokenNote}.${R}\n`);
    if (code !== 0) {
      process.stderr.write(`  ${RED}Server exited with code ${code}${R}\n`);
    }
    process.stderr.write('\n');
  },

  error(msg) {
    process.stderr.write(`  ${RED}${BOLD}ERROR:${R} ${msg}\n`);
  },

  proNag(callCount) {
    process.stderr.write(
      `\n  ${DIM}─── Free limit: ${callCount}/20 calls logged. ` +
      `Upgrade → ${CYAN}https://polar.sh/ai-forve-your-saas-developer/products/f679e369-bc00-455b-91f6-d63e89263a6d${R}${DIM} ───${R}\n\n`
    );
  },
};

module.exports = { display };
