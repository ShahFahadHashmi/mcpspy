#!/usr/bin/env node
'use strict';

const { startProxy } = require('../src/proxy');
const { activateLicense, getLicenseInfo, getPlan } = require('../src/license');
const { writeDefaultConfig } = require('../src/rules');
const { getLogPath } = require('../src/logger');
const { runSetup, runUnwrap } = require('../src/setup');
const { clearPins } = require('../src/pinning');

const POLAR_URL = 'https://polar.sh/ai-forve-your-saas-developer/products/f679e369-bc00-455b-91f6-d63e89263a6d';
const PERSONAL_PRICE = '$1';
const TEAM_PRICE = '$5';
const args = process.argv.slice(2);

// ─── Commands ────────────────────────────────────────────────────────────────

if (args[0] === 'setup') {
  const results = runSetup();
  if (results.length === 0) {
    console.log('\n  No Cursor or Claude Desktop MCP config files found on this machine.\n');
    console.log('  You can still wrap any server manually:\n  npx @mcp2pro/mcpspy -- <your-mcp-server>\n');
    process.exit(0);
  }
  console.log('');
  for (const r of results) {
    if (r.wrappedCount > 0) {
      console.log(`  ✅  ${r.client}: wrapped ${r.wrappedCount} MCP server(s)`);
      console.log(`      Config: ${r.file}`);
      if (r.backupPath) console.log(`      Backup: ${r.backupPath}`);
    } else {
      console.log(`  ℹ️  ${r.client}: all servers already wrapped (${r.skippedCount} skipped)`);
    }
  }
  console.log('\n  Restart Cursor / Claude Desktop to activate mcpspy protection.');
  console.log('  Run `npx @mcp2pro/mcpspy unwrap` anytime to revert.\n');
  process.exit(0);
}

if (args[0] === 'unwrap') {
  const results = runUnwrap();
  console.log('');
  if (results.length === 0) {
    console.log('  No Cursor or Claude Desktop MCP config files found.\n');
    process.exit(0);
  }
  for (const r of results) {
    console.log(`  ✅  ${r.client}: unwrapped ${r.unwrappedCount} server(s) in ${r.file}`);
  }
  console.log('\n  Restart Cursor / Claude Desktop to apply.\n');
  process.exit(0);
}

if (args[0] === 'trust') {
  const cleared = clearPins();
  console.log(cleared ? '\n  ✅  Cleared pinned tool schemas. Next run will re-pin.\n' : '\n  No pinned schemas found.\n');
  process.exit(0);
}

if (args[0] === 'activate') {
  const key = args[1];
  const teamFlag = args.indexOf('--team');
  const teamName = teamFlag !== -1 ? args[teamFlag + 1] : '';
  if (!key || key === '--team') {
    console.error('Usage: mcpspy activate MCPSPY-XXXX-XXXX-XXXX');
    console.error('       mcpspy activate MCPSPYTEAM-XXXX-XXXX-XXXX --team "Your Team"');
    process.exit(1);
  }
  const ok = activateLicense(key, teamName);
  if (ok) {
    const plan = getPlan();
    const label = plan === 'team' ? `Team${teamName ? ` (${teamName})` : ''}` : 'Personal';
    console.log(`\n  ✅  License activated. MCP Firewall ${label} is on.\n`);
    console.log('  Audit logs will be written to ~/.mcpspy/logs/\n');
    console.log('  npx @mcp2pro/mcpspy -- <your-mcp-server-command>\n');
  } else {
    console.error(`\n  ❌  Invalid license key. Personal is ${PERSONAL_PRICE}, Team is ${TEAM_PRICE}: ${POLAR_URL}\n`);
    process.exit(1);
  }
  process.exit(0);
}

if (args[0] === 'status') {
  const info = getLicenseInfo();
  const plan = getPlan();
  if (plan === 'team' && info) {
    console.log(`\n  MCP Firewall Team${info.team ? ` — ${info.team}` : ''} — licensed since ${new Date(info.activatedAt).toDateString()}\n`);
  } else if (plan === 'personal' && info) {
    console.log(`\n  MCP Firewall Personal — licensed since ${new Date(info.activatedAt).toDateString()}\n`);
  } else {
    console.log(`\n  MCP Firewall Free — unlimited calls. Personal audit logs ${PERSONAL_PRICE}. Team ${TEAM_PRICE}.\n`);
    console.log(`  ${POLAR_URL}\n`);
  }
  if (plan !== 'free') console.log(`  Logs saved to: ${getLogPath()}\n`);
  process.exit(0);
}

if (args[0] === 'init') {
  const created = writeDefaultConfig();
  if (created) {
    console.log(`\n  ✅  Default rules file created: ${created}`);
    console.log('  Edit it to add block/warn patterns.\n');
  } else {
    console.log('\n  Rules file already exists at ~/.mcpspy/rules.json\n');
  }
  process.exit(0);
}

if (args[0] === '--help' || args[0] === '-h' || args.length === 0) {
  console.log(`
  MCP Firewall (mcpspy) — local firewall for MCP tool calls

  USAGE
    npx @mcp2pro/mcpspy [flags] -- <mcp-server-command> [server-args...]

  QUICK SETUP (Cursor & Claude Desktop)
    npx @mcp2pro/mcpspy setup     Auto-wrap all your Cursor / Claude MCP servers
    npx @mcp2pro/mcpspy unwrap    Revert Cursor / Claude MCP config

  FLAGS (before --)
    --jail                 Lock file paths strictly to current working directory
    --strict-pin           Freeze server if tool schemas change (rug-pull defense)
    --max-chars <N>        Cap oversized tool responses (default: 24000 chars)
    --no-redact            Disable automatic API key / .env secret redaction
    --config, -c <path>    Path to custom rules.json

  COMMANDS
    setup                  Auto-wrap Cursor & Claude Desktop MCP servers
    unwrap                 Remove mcpspy wrapper from Cursor & Claude Desktop
    trust                  Re-trust changed MCP tool schemas
    init                   Create default rules file at ~/.mcpspy/rules.json
    activate <KEY>         Activate a Personal (${PERSONAL_PRICE}) or Team (${TEAM_PRICE}) key
    status                 Show license status

  Free
    ✓ Firewall, secret redaction, sandbox, schema pinning, token cap
    ✓ Unlimited tool calls

  Personal ${PERSONAL_PRICE} one-time
    ✓ JSONL audit logs in ~/.mcpspy/logs/
    Key format: MCPSPY-XXXX-XXXX-XXXX

  Team ${TEAM_PRICE} one-time
    ✓ JSONL audit logs tagged with your team name
    Key format: MCPSPYTEAM-XXXX-XXXX-XXXX
    npx @mcp2pro/mcpspy activate MCPSPYTEAM-XXXX-XXXX-XXXX --team "Your Team"

    Buy at: ${POLAR_URL}
`);
  process.exit(0);
}

// ─── Main: find "--" separator and launch proxy ───────────────────────────────

const separatorIdx = args.indexOf('--');
let serverCmd, serverArgs;
const options = { redact: true, jail: false, strictPin: false, maxChars: 24000 };

if (separatorIdx !== -1) {
  const flags = args.slice(0, separatorIdx);
  const rest = args.slice(separatorIdx + 1);
  serverCmd = rest[0];
  serverArgs = rest.slice(1);

  for (let i = 0; i < flags.length; i++) {
    if (flags[i] === '--config' || flags[i] === '-c') {
      options.config = flags[i + 1];
      i++;
    } else if (flags[i] === '--no-redact') {
      options.redact = false;
    } else if (flags[i] === '--jail') {
      options.jail = true;
    } else if (flags[i] === '--strict-pin') {
      options.strictPin = true;
    } else if (flags[i] === '--max-chars') {
      const n = parseInt(flags[i + 1], 10);
      if (!Number.isNaN(n)) options.maxChars = n;
      i++;
    }
  }
} else {
  serverCmd = args[0];
  serverArgs = args.slice(1);
}

if (!serverCmd) {
  console.error('\n  ❌  No MCP server command provided.\n');
  console.error('  Usage: npx @mcp2pro/mcpspy -- <your-mcp-server-command>\n');
  process.exit(1);
}

startProxy(serverCmd, serverArgs, options).catch((err) => {
  console.error('Fatal error:', err.message);
  process.exit(1);
});
