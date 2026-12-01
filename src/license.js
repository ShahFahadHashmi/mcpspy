'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const CONFIG_DIR = path.join(os.homedir(), '.mcpspy');
const LICENSE_FILE = path.join(CONFIG_DIR, 'license.json');

// Polar generates keys with format: MCPSPY_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
// Minimum length 20 chars after prefix — practically unguessable
function validateKey(key) {
  if (!key || typeof key !== 'string') return false;
  const clean = key.trim();
  // Must start with MCPSPY_ (case-insensitive) and be at least 28 chars total
  if (!/^MCPSPY_[A-Za-z0-9_-]{20,}$/i.test(clean)) return false;
  return true;
}

function isProUser() {
  if (!fs.existsSync(LICENSE_FILE)) return false;
  try {
    const data = JSON.parse(fs.readFileSync(LICENSE_FILE, 'utf8'));
    return validateKey(data.key);
  } catch {
    return false;
  }
}

function activateLicense(key) {
  if (!validateKey(key)) return false;
  if (!fs.existsSync(CONFIG_DIR)) fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(LICENSE_FILE, JSON.stringify({ key: key.trim().toUpperCase(), activatedAt: new Date().toISOString() }, null, 2));
  return true;
}

function getLicenseInfo() {
  if (!fs.existsSync(LICENSE_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(LICENSE_FILE, 'utf8'));
  } catch {
    return null;
  }
}

module.exports = { isProUser, activateLicense, getLicenseInfo, validateKey };
