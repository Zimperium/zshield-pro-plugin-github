// src/action.js
const axios = require('axios');
const core = require('@actions/core');
const fs = require('fs');
const glob = require('glob');
const path = require('path');
const FormData = require('form-data');

/* =========================
 * Inputs
 * ========================= */
const consoleUrl = core.getInput('console_url', { required: true });
const clientId = core.getInput('client_id', { required: true });
const clientSecret = core.getInput('client_secret', { required: true });
const appFilePattern = core.getInput('app_file', { required: true });

const teamName = core.getInput('team_name', { required: true });
const groupName = core.getInput('group_name', { required: true });

const protectionJsonInline = core.getInput('app_protection_request', { required: false });
const protectionJsonFile = core.getInput('app_protection_request_file', { required: false });

const certificateFileInput = core.getInput('certificate_file', { required: false });

const timeoutMinutes = parseInt(core.getInput('timeout_minutes') || '60', 10);
const pollIntervalSeconds = parseInt(core.getInput('poll_interval_seconds') || '15', 10);
const outputFileInput = core.getInput('output_file', { required: false });

/* =========================
 * Base URL normalization
 * ========================= */
let baseUrl = consoleUrl;
if (!/^https?:\/\//i.test(baseUrl)) {
  throw new Error(`console_url must include scheme (https://...). Got: ${baseUrl}`);
}
if (baseUrl.endsWith('/')) baseUrl = baseUrl.slice(0, -1);

/* =========================
 * Constants
 * ========================= */
const STATUS_POLL_TIME = pollIntervalSeconds * 1000;
const MAX_POLL_TIME = timeoutMinutes * 60 * 1000;
const MAX_FILES = 5;

let loginResponse;

/* =========================
 * Small helpers
 * ========================= */
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function ensureAbs(p) {
  if (!p) return p;
  if (path.isAbsolute(p)) return p;
  const ws = process.env.GITHUB_WORKSPACE || process.cwd();
  return path.join(ws, p);
}

function base64UrlDecodeToJson(b64url) {
  const normalized = b64url.replace(/-/g, '+').replace(/_/g, '/')
    .padEnd(Math.ceil(b64url.length / 4) * 4, '=');
  return JSON.parse(Buffer.from(normalized, 'base64').toString('utf8'));
}

// Less-leaky URL summary: host + first path segment only (no query/signature)
function safeUrlSummary(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const parts = (u.pathname || '').split('/').filter(Boolean);
    const shortPath = parts.length ? `/${parts[0]}/...` : '/';
    return `host="${u.host}" path="${shortPath}"`;
  } catch (_) {
    return 'host="<invalid>" path="<invalid>"';
  }
}

function sanitizeFilename(name, fallback) {
  const base = (name || '').trim().replace(/^.*[\\/]/, ''); // drop any path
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
      try { body = JSON.stringify(body); } catch (_) {}
    }
    return `HTTP ${status} ${statusText} - ${body}`;
  }
  return err.message ? err.message : String(err);
}

async function readStreamSnippet(stream, maxBytes = 1600) {
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    chunks.push(b);
    total += b.length;
    if (total >= maxBytes) break;
  }
  return Buffer.concat(chunks).slice(0, maxBytes).toString('utf8');
}

/* =========================
 * Auth (token cached until exp)
 * ========================= */
async function loginHttpRequest() {
  core.setSecret(clientSecret);

  if (loginResponse?.accessToken) {
    try {
      const parts = loginResponse.accessToken.split('.');
      if (parts.length >= 2) {
        const claims = base64UrlDecodeToJson(parts[1]);
        if (Date.now() < claims.exp * 1000) return loginResponse;
      }
    } catch (_) {
      // ignore and re-login
    }
  }

  const url = `${baseUrl}/api/auth/v1/api_keys/login`;
  const resp = await axios.post(
    url,
    { clientId, secret: clientSecret },
    { headers: { 'Content-Type': 'application/json' } }
  );

  loginResponse = resp.data;
  if (!loginResponse?.accessToken) {
    throw new Error(`Login response missing accessToken: ${JSON.stringify(resp.data)}`);
  }

  core.setSecret(loginResponse.accessToken);
  core.info('Authentication successful');
  return loginResponse;
}

/* =========================
 * Files
 * ========================= */
async function getMatchingFiles(pattern) {
  const files = await glob.glob(pattern);
  if (files.length === 0) throw new Error(`No files found matching pattern: ${pattern}`);
  if (files.length > MAX_FILES) {
    throw new Error(`Pattern matched ${files.length} files, exceeds max ${MAX_FILES}. Narrow the pattern.`);
  }
  return files;
}

/* =========================
 * Team / Group resolution
 * ========================= */
async function getTeams() {
  const auth = await loginHttpRequest();
  const resp = await axios.get(`${baseUrl}/api/auth/public/v1/teams`, {
    headers: { Authorization: `Bearer ${auth.accessToken}` }
  });
  return resp.data.content;
}

async function resolveTeamId(name) {
  const teams = await getTeams();
  const t = teams.find((x) => x.name === name);
  if (!t) throw new Error(`Team "${name}" not found. Available teams: ${teams.map(x => x.name).join(', ')}`);
  core.info(`Resolved team "${name}" -> ${t.id}`);
  return t.id;
}

async function getGroups() {
  const auth = await loginHttpRequest();
  const resp = await axios.get(`${baseUrl}/api/mtd-policy/public/v1/groups`, {
    headers: { Authorization: `Bearer ${auth.accessToken}` }
  });
  return resp.data;
}

async function resolveGroupId(name, teamId) {
  const groups = await getGroups();
  const matches = groups.filter((g) => g.name === name);
  if (matches.length === 0) {
    throw new Error(`Group "${name}" not found. Visible groups: ${groups.map(g => g.name).join(', ')}`);
  }

  const teamScoped = matches.filter((g) => g.team?.id === teamId);
  if (teamScoped.length === 1) {
    core.info(`Resolved team-scoped group "${name}" -> ${teamScoped[0].id}`);
    return teamScoped[0].id;
  }
  if (teamScoped.length > 1) throw new Error(`Group "${name}" is ambiguous within team ${teamId}.`);

  const global = matches.filter((g) => !g.team);
  if (global.length === 1) {
    core.info(`Resolved global group "${name}" -> ${global[0].id}`);
    return global[0].id;
  }
  if (global.length > 1) throw new Error(`Multiple global groups named "${name}" found.`);

  throw new Error(`Group "${name}" exists but is not accessible for team ${teamId}.`);
}

/* =========================
 * Protection request
 * ========================= */
function buildProtectionRequest(teamId, groupId) {
  let req;
  if (protectionJsonFile) {
    req = JSON.parse(fs.readFileSync(ensureAbs(protectionJsonFile), 'utf8'));
  } else if (protectionJsonInline) {
    req = JSON.parse(protectionJsonInline);
  } else {
    req = {
      description: 'CI zShield Pro protection',
      signatureVerification: false,
      staticDexEncryption: true,
      resourceEncryption: true,
      metadataEncryption: true,
      codeObfuscation: false,
      runtimeProtection: true,
      autoScanBuild: true
    };
  }

  req.teamId = teamId;
  req.groupId = groupId;
  return req;
}

/* =========================
 * Protect + Poll
 * ========================= */
async function submitProtect(filePath, protectionRequest, certificateFile) {
  const auth = await loginHttpRequest();

  const form = new FormData();
  form.append('file', fs.createReadStream(filePath));
  form.append('appProtectionRequest', JSON.stringify(protectionRequest), { contentType: 'application/json' });

  if (certificateFile) {
    const certAbs = ensureAbs(certificateFile);
    if (!fs.existsSync(certAbs)) throw new Error(`Certificate file not found: ${certAbs}`);
    if (path.extname(certAbs).toLowerCase() !== '.der') {
      throw new Error('Certificate must be in .der format (DER-encoded). Provide a .der file, not .pem');
    }
    form.append('certificateFile', fs.createReadStream(certAbs), {
      filename: path.basename(certAbs),
      contentType: 'application/x-x509-ca-cert'
    });
  }

  const resp = await axios.post(`${baseUrl}/api/zapp/public/v1/builds/protect`, form, {
    headers: { ...form.getHeaders(), Authorization: `Bearer ${auth.accessToken}` },
    maxBodyLength: Infinity,
    maxContentLength: Infinity
  });

  return resp.data;
}

async function getBuild(buildId) {
  const auth = await loginHttpRequest();
  const resp = await axios.get(`${baseUrl}/api/zapp/public/v1/builds/${buildId}`, {
    headers: { Authorization: `Bearer ${auth.accessToken}` }
  });
  return resp.data;
}

async function pollUntilReady(buildId) {
  const start = Date.now();
  while (Date.now() - start < MAX_POLL_TIME) {
    const b = await getBuild(buildId);
    core.info(`${new Date().toISOString()} - state=${b.state} protectedUrl=${b.protectedUrl ? 'present' : 'null'}`);

    if (b.protectedUrl) return b;
    if (b.state === 'FAILED' || b.state === 'ERROR') throw new Error(`zShield build failed: ${JSON.stringify(b)}`);

    await sleep(STATUS_POLL_TIME);
  }
  throw new Error(`Timed out waiting for protected artifact after ${timeoutMinutes} minutes.`);
}

/* =========================
 * Signed URL + Download
 * ========================= */
async function getProtectedLink(buildId) {
  const auth = await loginHttpRequest();
  const url = `${baseUrl}/api/zapp/public/v1/builds/${buildId}/protected`;

  const resp = await axios.get(url, {
    headers: { Authorization: `Bearer ${auth.accessToken}`, Accept: 'application/json' }
  });

  if (!resp.data?.url) throw new Error(`Unexpected /protected response: ${JSON.stringify(resp.data)}`);
  return resp.data; // { name, url }
}

async function downloadFromSignedUrl(signedUrl, inputFile, serverName) {
  const baseName = path.basename(inputFile, path.extname(inputFile));
  const fallback = `${baseName}_zshield_protected.apk`;
  const finalName = sanitizeFilename(serverName, fallback);
  const outPath = outputFileInput ? sanitizeFilename(outputFileInput, fallback) : finalName;

  core.info(`Downloading protected artifact to ${outPath}...`);
  core.info(`Signed URL (sanitized): ${safeUrlSummary(signedUrl)}`);

  const resp = await axios.get(signedUrl, {
    responseType: 'stream',
    maxRedirects: 10,
    proxy: false,
    headers: { Accept: '*/*' },
    validateStatus: () => true
  });

  const ct = String(resp.headers?.['content-type'] || '');
  const cl = String(resp.headers?.['content-length'] || '');
  const finalUrl = resp.request?.res?.responseUrl || signedUrl;

  core.info(`Download response: status=${resp.status} content-type="${ct}" content-length="${cl}"`);
  core.info(`Final URL (sanitized): ${safeUrlSummary(finalUrl)}`);

  if (resp.status < 200 || resp.status >= 300) {
    const snippet = await readStreamSnippet(resp.data);
    throw new Error(`Signed URL download failed HTTP ${resp.status}. Body starts:\n${snippet}`);
  }

  // Content-type can be octet-stream for APK; only hard-fail on obvious markup.
  if (ct.includes('text/html') || ct.includes('application/xml') || ct.includes('text/xml')) {
    const snippet = await readStreamSnippet(resp.data);
    throw new Error(`Signed URL returned ${ct}, not APK. Body starts:\n${snippet}`);
  }

  await new Promise((resolve, reject) => {
    const writer = fs.createWriteStream(outPath);
    resp.data.pipe(writer);
    writer.on('finish', resolve);
    writer.on('error', reject);
  });

  const stats = fs.statSync(outPath);
  core.info(`Download complete: ${outPath} (${stats.size} bytes)`);

  // APK is ZIP => "PK"
  const fd = fs.openSync(outPath, 'r');
  const magic = Buffer.alloc(2);
  fs.readSync(fd, magic, 0, 2, 0);
  fs.closeSync(fd);

  if (!(magic[0] === 0x50 && magic[1] === 0x4B)) {
    const head = fs.readFileSync(outPath).slice(0, 800).toString('utf8');
    throw new Error(`Downloaded file is not ZIP/APK (missing PK). First bytes:\n${head}`);
  }
  if (stats.size < 10000) {
    const head = fs.readFileSync(outPath).slice(0, 1200).toString('utf8');
    throw new Error(`Downloaded file is unexpectedly small (${stats.size} bytes). First bytes:\n${head}`);
  }

  return outPath;
}

/* =========================
 * Main
 * ========================= */
async function run() {
  core.debug(`Base URL: ${baseUrl}`);
  core.debug(`app pattern: ${appFilePattern}`);
  core.debug(`team: ${teamName}`);
  core.debug(`group: ${groupName}`);

  const files = await getMatchingFiles(appFilePattern);
  if (files.length !== 1) {
    throw new Error(`app_file must resolve to exactly 1 file for zShield Pro. Matched: ${files.join(', ')}`);
  }

  const file = files[0];

  const teamId = await resolveTeamId(teamName);
  const groupId = await resolveGroupId(groupName, teamId);

  core.info(`Submitting protection job for ${file}`);

  const protectionRequest = buildProtectionRequest(teamId, groupId);

  const certToSend = protectionRequest.signatureVerification && certificateFileInput ? certificateFileInput : null;
  if (certificateFileInput && !protectionRequest.signatureVerification) {
    core.info('certificate_file provided but signatureVerification not enabled in protection settings; certificate will be ignored');
  }

  const submitResp = await submitProtect(file, protectionRequest, certToSend);

  const buildId = submitResp.buildId;
  if (!buildId) throw new Error(`Protect response missing buildId: ${JSON.stringify(submitResp)}`);

  core.setOutput('build_id', String(buildId));

  await pollUntilReady(buildId);

  const link = await getProtectedLink(buildId);

  core.info(`Protected artifact name: "${link.name || ''}"`);
  core.info(`Protected artifact signed URL: ${safeUrlSummary(link.url)}`);

  // Output: contains temporary signature; don't log it.
  core.setSecret(link.url);
  core.setOutput('protected_url', link.url);

  const protectedPath = await downloadFromSignedUrl(link.url, file, link.name);
  core.setOutput('protected_file', protectedPath);

  core.info('zShield Pro Action Finished');
}

run().catch((err) => core.setFailed(formatAxiosError(err)));
