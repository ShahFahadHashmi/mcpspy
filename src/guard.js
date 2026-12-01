'use strict';

const path = require('path');
const os = require('os');

const ALWAYS_BLOCKED_SEGMENTS = [
  '.ssh',
  '.aws',
  '.gnupg',
  '.npmrc',
  '.pypirc',
  '.netrc',
  'id_rsa',
  'id_ed25519',
  '.kube/config',
  '.docker/config.json',
];

const PATH_KEY_HINT = /^(path|file|filepath|file_path|dir|directory|folder|target|source|src|dest|destination|cwd|root|filename)$/i;

function isPathLike(key, val) {
  if (typeof val !== 'string' || val.length === 0) return false;
  if (PATH_KEY_HINT.test(key)) return true;
  if (val.startsWith('~/') || val.startsWith('~\\')) return true;
  if (val.startsWith('/Users/') || val.startsWith('/home/') || val.startsWith('/etc/')) return true;
  if (/^[A-Za-z]:[\\/]/.test(val)) return true;
  if (val.includes('../') || val.includes('..\\')) return true;
  return false;
}

function expandHome(p) {
  if (p.startsWith('~/') || p.startsWith('~\\')) {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

function containsSensitiveSegment(rawPath) {
  const normalized = rawPath.replace(/\\/g, '/').toLowerCase();
  return ALWAYS_BLOCKED_SEGMENTS.find((seg) => {
    const s = seg.toLowerCase();
    return (
      normalized.includes(`/${s}/`) ||
      normalized.endsWith(`/${s}`) ||
      normalized === s
    );
  });
}

function findPathsInArgs(obj, parentKey = '', out = []) {
  if (typeof obj === 'string') {
    if (isPathLike(parentKey, obj)) out.push(obj);
    return out;
  }
  if (Array.isArray(obj)) {
    for (const item of obj) findPathsInArgs(item, parentKey, out);
    return out;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      findPathsInArgs(v, k, out);
    }
  }
  return out;
}

/**
 * Check tool call arguments against sensitive credential paths and optional
 * workspace jail root. Returns { blocked: boolean, reason?: string, path?: string }.
 */
function checkPathSandbox(args, options = {}) {
  const paths = findPathsInArgs(args);
  const jailRoot = options.jailRoot ? path.resolve(options.jailRoot) : null;

  for (const raw of paths) {
    const sensitive = containsSensitiveSegment(raw);
    if (sensitive) {
      return {
        blocked: true,
        reason: `sensitive credential path (${sensitive})`,
        path: raw,
      };
    }

    if (jailRoot) {
      const resolved = path.resolve(jailRoot, expandHome(raw));
      const rel = path.relative(jailRoot, resolved);
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        return {
          blocked: true,
          reason: `outside workspace jail (${jailRoot})`,
          path: raw,
        };
      }
    }
  }

  return { blocked: false };
}

/**
 * Estimate token count (~4 chars per token) and cap oversized tool responses
 * to prevent context blowups and unexpected API bills.
 */
function capToolResponse(content, maxChars = 24000) {
  const rawJson = JSON.stringify(content ?? '');
  const originalChars = rawJson.length;
  const estTokens = Math.ceil(originalChars / 4);

  if (!maxChars || maxChars <= 0 || originalChars <= maxChars) {
    return {
      content,
      truncated: false,
      originalChars,
      finalChars: originalChars,
      estTokens,
      savedTokens: 0,
    };
  }

  let remaining = maxChars;
  let truncated = false;

  function trimNode(node) {
    if (typeof node === 'string') {
      if (node.length <= remaining) {
        remaining -= node.length;
        return node;
      }
      truncated = true;
      const slice = node.slice(0, Math.max(0, remaining));
      remaining = 0;
      return `${slice}\n\n[mcpspy: truncated ${node.length - slice.length} chars to protect context & API cost]`;
    }
    if (Array.isArray(node)) {
      return node.map(trimNode);
    }
    if (node && typeof node === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(node)) {
        out[k] = trimNode(v);
      }
      return out;
    }
    return node;
  }

  const capped = trimNode(content);
  const finalChars = JSON.stringify(capped ?? '').length;
  const finalTokens = Math.ceil(finalChars / 4);

  return {
    content: capped,
    truncated,
    originalChars,
    finalChars,
    estTokens: finalTokens,
    savedTokens: Math.max(0, estTokens - finalTokens),
  };
}

module.exports = {
  checkPathSandbox,
  capToolResponse,
  findPathsInArgs,
};
