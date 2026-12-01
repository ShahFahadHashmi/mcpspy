'use strict';

/**
 * High-confidence secret & credential patterns.
 * Designed to catch real API keys, tokens, private keys, and .env secrets
 * before they leak from MCP tool responses into an LLM context.
 */
const SECRET_PATTERNS = [
  {
    name: 'Private Key',
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/g,
    mask: () => '[REDACTED_PRIVATE_KEY]',
  },
  {
    name: 'Anthropic Key',
    regex: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g,
    mask: (m) => `${m.slice(0, 10)}****${m.slice(-4)}`,
  },
  {
    name: 'OpenAI Key',
    regex: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b/g,
    mask: (m) => `${m.slice(0, 7)}****${m.slice(-4)}`,
  },
  {
    name: 'Stripe Key',
    regex: /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g,
    mask: (m) => `${m.slice(0, 8)}****${m.slice(-4)}`,
  },
  {
    name: 'AWS Access Key',
    regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    mask: (m) => `${m.slice(0, 6)}****${m.slice(-4)}`,
  },
  {
    name: 'GitHub Token',
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
    mask: (m) => `${m.slice(0, 6)}****${m.slice(-4)}`,
  },
  {
    name: 'Polar Token',
    regex: /\bpolar_oat_[A-Za-z0-9_-]{20,}\b/g,
    mask: (m) => `${m.slice(0, 10)}****${m.slice(-4)}`,
  },
  {
    name: 'npm Token',
    regex: /\bnpm_[A-Za-z0-9]{20,}\b/g,
    mask: (m) => `${m.slice(0, 6)}****${m.slice(-4)}`,
  },
  {
    name: 'Slack Token',
    regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
    mask: (m) => `${m.slice(0, 7)}****${m.slice(-4)}`,
  },
  {
    name: 'Connection String',
    regex: /\b(?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s]+:[^@\s]+@[^\s"']+/gi,
    mask: (m) => m.replace(/\/\/([^:]+):([^@]+)@/, '//$1:****@'),
  },
  {
    name: '.env Secret',
    regex: /^([A-Z0-9_]*(?:SECRET|PASSWORD|PASSWD|API_KEY|AUTH_TOKEN|ACCESS_TOKEN|PRIVATE_KEY|JWT_SECRET|SIGNING_KEY|WEBHOOK_SECRET)[A-Z0-9_]*)\s*=\s*(['"]?)([^\r\n'"]{4,})\2/gim,
    mask: (_m, key, quote) => `${key}=${quote}[REDACTED]${quote}`,
  },
];

/**
 * Redact secrets inside a string, returning { text, count, types }.
 */
function redactString(input) {
  if (typeof input !== 'string' || input.length === 0) {
    return { text: input, count: 0, types: [] };
  }

  let text = input;
  let count = 0;
  const types = new Set();

  for (const rule of SECRET_PATTERNS) {
    rule.regex.lastIndex = 0;
    text = text.replace(rule.regex, (...args) => {
      count++;
      types.add(rule.name);
      return rule.mask(...args);
    });
  }

  return { text, count, types: [...types] };
}

/**
 * Recursively redact secrets inside any JSON-serializable value.
 */
function redactValue(value) {
  if (typeof value === 'string') {
    const res = redactString(value);
    return { value: res.text, count: res.count, types: res.types };
  }

  if (Array.isArray(value)) {
    let totalCount = 0;
    const allTypes = new Set();
    const mapped = value.map((item) => {
      const res = redactValue(item);
      totalCount += res.count;
      res.types.forEach((t) => allTypes.add(t));
      return res.value;
    });
    return { value: mapped, count: totalCount, types: [...allTypes] };
  }

  if (value && typeof value === 'object') {
    let totalCount = 0;
    const allTypes = new Set();
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const res = redactValue(v);
      totalCount += res.count;
      res.types.forEach((t) => allTypes.add(t));
      out[k] = res.value;
    }
    return { value: out, count: totalCount, types: [...allTypes] };
  }

  return { value, count: 0, types: [] };
}

module.exports = { redactString, redactValue, SECRET_PATTERNS };
