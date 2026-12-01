'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const CONFIG_DIR = path.join(os.homedir(), '.mcpspy');
const LICENSE_FILE = path.join(CONFIG_DIR, 'license.json');

const PERSONAL_POLAR = /^MCPSPY-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/i;
const TEAM_POLAR = /^MCPSPYTEAM-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/i;
const PERSONAL_KEY = /^MCPSPY_[A-Za-z0-9_-]{20,}$/i;
const TEAM_KEY = /^MCPSPYTEAM_[A-Za-z0-9_-]{20,}$/i;

function licensePlan(key) {
  if (!key || typeof key !== 'string') return 'free';
  const clean = key.trim();
  if (TEAM_POLAR.test(clean) || TEAM_KEY.test(clean)) return 'team';
  if (PERSONAL_POLAR.test(clean) || PERSONAL_KEY.test(clean)) return 'personal';
  return 'free';
}

function validateKey(key) {
  return licensePlan(key) !== 'free';
}

function readLicense() {
  if (!fs.existsSync(LICENSE_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(LICENSE_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function isProUser() {
  const data = readLicense();
  return Boolean(data && validateKey(data.key));
}

function getPlan() {
  const data = readLicense();
  if (!data) return 'free';
  return licensePlan(data.key);
}

function activateLicense(key, teamName) {
  const plan = licensePlan(key);
  if (plan === 'free') return false;
  if (!fs.existsSync(CONFIG_DIR)) fs.mkdirSync(CONFIG_DIR, { recursive: true });
  const record = {
    key: key.trim().toUpperCase(),
    plan,
    activatedAt: new Date().toISOString(),
  };
  if (plan === 'team' && teamName && String(teamName).trim()) {
    record.team = String(teamName).trim();
  }
  fs.writeFileSync(LICENSE_FILE, JSON.stringify(record, null, 2));
  return true;
}

function getLicenseInfo() {
  return readLicense();
}

module.exports = { isProUser, activateLicense, getLicenseInfo, validateKey, licensePlan, getPlan };
