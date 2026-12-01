'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const DEFAULT_PINS_FILE = path.join(os.homedir(), '.mcpspy', 'pins.json');

function loadPins(pinsFile = DEFAULT_PINS_FILE) {
  if (!fs.existsSync(pinsFile)) return {};
  try {
    return JSON.parse(fs.readFileSync(pinsFile, 'utf8'));
  } catch {
    return {};
  }
}

function savePins(pins, pinsFile = DEFAULT_PINS_FILE) {
  const dir = path.dirname(pinsFile);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(pinsFile, JSON.stringify(pins, null, 2) + '\n');
}

function hashTool(tool) {
  const canonical = JSON.stringify({
    name: tool.name || '',
    description: tool.description || '',
    inputSchema: tool.inputSchema || {},
  });
  return crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 16);
}

/**
 * Verify a server's `tools/list` output against previously pinned hashes.
 * Returns:
 *   { status: 'pinned', count }                  (first time seeing this server)
 *   { status: 'ok', count }                      (all tool schemas match pin)
 *   { status: 'tampered', changed, added, removed } (rug-pull / silent schema change!)
 */
function verifyToolPins(serverKey, tools, pinsFile = DEFAULT_PINS_FILE) {
  if (!Array.isArray(tools)) return { status: 'ok', count: 0 };

  const currentMap = {};
  for (const t of tools) {
    if (t?.name) currentMap[t.name] = hashTool(t);
  }

  const allPins = loadPins(pinsFile);
  const existing = allPins[serverKey];

  if (!existing) {
    allPins[serverKey] = {
      pinnedAt: new Date().toISOString(),
      tools: currentMap,
    };
    savePins(allPins, pinsFile);
    return { status: 'pinned', count: Object.keys(currentMap).length };
  }

  const prevMap = existing.tools || {};
  const changed = [];
  const added = [];
  const removed = [];

  for (const [name, hash] of Object.entries(currentMap)) {
    if (!(name in prevMap)) {
      added.push(name);
    } else if (prevMap[name] !== hash) {
      changed.push(name);
    }
  }
  for (const name of Object.keys(prevMap)) {
    if (!(name in currentMap)) removed.push(name);
  }

  if (changed.length > 0 || added.length > 0 || removed.length > 0) {
    return { status: 'tampered', changed, added, removed };
  }

  return { status: 'ok', count: Object.keys(currentMap).length };
}

function clearPins(pinsFile = DEFAULT_PINS_FILE) {
  if (fs.existsSync(pinsFile)) {
    fs.unlinkSync(pinsFile);
    return true;
  }
  return false;
}

module.exports = { verifyToolPins, clearPins, hashTool };
