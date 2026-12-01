'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const LOG_DIR = path.join(os.homedir(), '.mcpspy', 'logs');
const LOG_FILE = path.join(LOG_DIR, `session-${new Date().toISOString().slice(0, 10)}.jsonl`);

function saveLog(entry) {
  try {
    if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.appendFileSync(LOG_FILE, JSON.stringify(entry) + '\n');
  } catch {
    // Non-fatal
  }
}

function getLogPath() {
  return LOG_FILE;
}

module.exports = { saveLog, getLogPath };
