const path = require('path');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function ensureAbs(filePath, options = {}) {
  if (!filePath) return filePath;
  const pathModule = options.pathModule || path;
  if (pathModule.isAbsolute(filePath)) return filePath;

  const workspace = options.workspace || process.env.GITHUB_WORKSPACE || options.cwd || process.cwd();
  return pathModule.join(workspace, filePath);
}

function normalizeBaseUrl(consoleUrl) {
  if (!consoleUrl || !/^https?:\/\//i.test(consoleUrl)) {
    throw new Error(`console_url must include scheme (https://...). Got: ${consoleUrl}`);
  }
  return consoleUrl.endsWith('/') ? consoleUrl.slice(0, -1) : consoleUrl;
}

function parsePositiveInt(rawValue, inputName, defaultValue) {
  const value = rawValue === undefined || rawValue === null || rawValue === '' ? defaultValue : rawValue;
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${inputName} must be a positive integer. Got: ${value}`);
  }
  return parsed;
}

function base64UrlDecodeToJson(b64url) {
  const normalized = b64url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(b64url.length / 4) * 4, '=');
  return JSON.parse(Buffer.from(normalized, 'base64').toString('utf8'));
}

function safeUrlSummary(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const parts = (url.pathname || '').split('/').filter(Boolean);
    const shortPath = parts.length ? `/${parts[0]}/...` : '/';
    return `host="${url.host}" path="${shortPath}"`;
  } catch (_) {
    return 'host="<invalid>" path="<invalid>"';
  }
}

function sanitizeFilename(name, fallback) {
  const base = (name || '').trim().replace(/^.*[\\/]/, '');
  const cleaned = base.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_');
  return cleaned || fallback;
}

function formatAxiosError(err) {
  if (!err) return 'Unknown error';
  if (err.response) {
    const status = err.response.status;
    const statusText = err.response.statusText || '';
    let body = err.response.data;
    if (Buffer.isBuffer(body)) body = body.toString('utf8');
    if (typeof body === 'object') {
      try {
        body = JSON.stringify(body);
      } catch (_) {
        body = String(body);
      }
    }
    return `HTTP ${status} ${statusText} - ${body}`;
  }
  return err.message ? err.message : String(err);
}

async function readStreamSnippet(stream, maxBytes = 1600) {
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    chunks.push(buffer);
    total += buffer.length;
    if (total >= maxBytes) break;
  }
  return Buffer.concat(chunks).slice(0, maxBytes).toString('utf8');
}

module.exports = {
  base64UrlDecodeToJson,
  ensureAbs,
  formatAxiosError,
  normalizeBaseUrl,
  parsePositiveInt,
  readStreamSnippet,
  safeUrlSummary,
  sanitizeFilename,
  sleep
};
