'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const PACKAGE_NAME = '@mcp2pro/mcpspy';

/**
 * Return known MCP client config locations for the current OS.
 */
function getClientConfigPaths() {
  const home = os.homedir();
  const platform = process.platform;
  const candidates = [
    { client: 'Cursor', file: path.join(home, '.cursor', 'mcp.json') },
  ];

  if (platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    candidates.push({
      client: 'Claude Desktop',
      file: path.join(appData, 'Claude', 'claude_desktop_config.json'),
    });
  } else if (platform === 'darwin') {
    candidates.push({
      client: 'Claude Desktop',
      file: path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'),
    });
  } else {
    candidates.push({
      client: 'Claude Desktop',
      file: path.join(home, '.config', 'Claude', 'claude_desktop_config.json'),
    });
  }

  return candidates;
}

function isAlreadyWrapped(serverCfg) {
  if (!serverCfg || typeof serverCfg !== 'object') return false;
  const cmd = String(serverCfg.command || '');
  const args = Array.isArray(serverCfg.args) ? serverCfg.args.map(String) : [];
  return (
    cmd.includes('mcpspy') ||
    args.some((a) => a === 'mcpspy' || a === PACKAGE_NAME)
  );
}

/**
 * Wrap all mcpServers in a single JSON config file.
 * Returns { wrappedCount, skippedCount, backupPath }.
 */
function wrapConfigFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const data = JSON.parse(raw);

  if (!data.mcpServers || typeof data.mcpServers !== 'object') {
    return { wrappedCount: 0, skippedCount: 0, backupPath: null };
  }

  let wrappedCount = 0;
  let skippedCount = 0;

  for (const [, serverCfg] of Object.entries(data.mcpServers)) {
    if (!serverCfg || !serverCfg.command) {
      skippedCount++;
      continue;
    }
    if (isAlreadyWrapped(serverCfg)) {
      skippedCount++;
      continue;
    }

    const origCmd = serverCfg.command;
    const origArgs = Array.isArray(serverCfg.args) ? serverCfg.args : [];

    serverCfg.command = 'npx';
    serverCfg.args = ['-y', PACKAGE_NAME, '--', origCmd, ...origArgs];
    wrappedCount++;
  }

  let backupPath = null;
  if (wrappedCount > 0) {
    backupPath = filePath.replace(/\.json$/i, '.mcpspy-backup.json');
    if (!fs.existsSync(backupPath)) {
      fs.writeFileSync(backupPath, raw);
    }
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n');
  }

  return { wrappedCount, skippedCount, backupPath };
}

/**
 * Unwrap mcpspy from all mcpServers in a single JSON config file.
 */
function unwrapConfigFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const data = JSON.parse(raw);

  if (!data.mcpServers || typeof data.mcpServers !== 'object') {
    return { unwrappedCount: 0 };
  }

  let unwrappedCount = 0;

  for (const [, serverCfg] of Object.entries(data.mcpServers)) {
    if (!isAlreadyWrapped(serverCfg)) continue;

    const args = Array.isArray(serverCfg.args) ? serverCfg.args : [];
    const sepIdx = args.indexOf('--');
    if (sepIdx !== -1 && args[sepIdx + 1]) {
      serverCfg.command = args[sepIdx + 1];
      serverCfg.args = args.slice(sepIdx + 2);
      unwrappedCount++;
    }
  }

  if (unwrappedCount > 0) {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n');
  }

  return { unwrappedCount };
}

function runSetup(customPaths) {
  const targets = (customPaths || getClientConfigPaths()).filter((t) => fs.existsSync(t.file));
  return targets.map((t) => ({
    ...t,
    ...wrapConfigFile(t.file),
  }));
}

function runUnwrap(customPaths) {
  const targets = (customPaths || getClientConfigPaths()).filter((t) => fs.existsSync(t.file));
  return targets.map((t) => ({
    ...t,
    ...unwrapConfigFile(t.file),
  }));
}

module.exports = {
  getClientConfigPaths,
  wrapConfigFile,
  unwrapConfigFile,
  runSetup,
  runUnwrap,
};
