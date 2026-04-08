const { execFileSync } = require('child_process');
const { PassThrough } = require('stream');
const os = require('os');
const path = require('path');

const ZIP_LIST_MAX_BUFFER = 64 * 1024 * 1024;

const SUPPORTED_ARTIFACTS = {
  '.apk': { extension: '.apk', label: 'Android APK', isZipLike: true, minBytes: 10000 },
  '.aab': { extension: '.aab', label: 'Android App Bundle', isZipLike: true, minBytes: 10000 },
  '.xcarchive.zip': {
    extension: '.xcarchive.zip',
    label: 'iOS xcarchive ZIP',
    isZipLike: true,
    minBytes: 10000,
    preUploadValidator: validateIosArchiveUpload
  }
};

function detectArtifactType(filePath, pathModule = path) {
  const normalizedPath = String(filePath).toLowerCase();
  const supportedExtension = Object.keys(SUPPORTED_ARTIFACTS)
    .sort((left, right) => right.length - left.length)
    .find((extension) => normalizedPath.endsWith(extension));

  const artifact = supportedExtension ? SUPPORTED_ARTIFACTS[supportedExtension] : null;
  if (!artifact) {
    const actualExtension = pathModule.extname(filePath).toLowerCase() || '<none>';
    throw new Error(`Unsupported app file type "${actualExtension}". Supported: .apk, .aab, .xcarchive.zip`);
  }
  return artifact;
}

function stripArtifactExtension(filePath, artifact, pathModule = path) {
  if (filePath.toLowerCase().endsWith(artifact.extension)) {
    return pathModule.basename(filePath, artifact.extension);
  }
  return pathModule.basename(filePath, pathModule.extname(filePath));
}

function deriveOutputFilename({ inputFile, serverName, outputFile, artifact, pathModule = path }) {
  const baseName = stripArtifactExtension(inputFile, artifact, pathModule);
  const fallback = `${baseName}_zshield_protected${artifact.extension}`;

  if (outputFile) {
    return require('./helpers').sanitizeFilename(outputFile, fallback);
  }

  if (serverName) {
    return require('./helpers').sanitizeFilename(serverName, fallback);
  }

  return fallback;
}

function cloneReadable(stream) {
  const clone = new PassThrough();
  stream.pipe(clone);
  return clone;
}

function listZipEntries(filePath, execFileSyncFn = execFileSync) {
  return execFileSyncFn('/usr/bin/unzip', ['-Z1', filePath], {
    encoding: 'utf8',
    maxBuffer: ZIP_LIST_MAX_BUFFER
  })
    .split('\n')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function findMainAppBinary(entries) {
  const appEntries = entries.filter((entry) => /(^|\/)Products\/Applications\/[^/]+\.app\/[^/]+$/.test(entry));
  return appEntries.find((entry) => {
    const appName = entry.match(/\/([^/]+)\.app\/([^/]+)$/);
    return appName && appName[1] === appName[2];
  }) || null;
}

function extractZipEntryToTemp({ archivePath, zipEntryPath, fs, execFileSyncFn = execFileSync }) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zshield-ios-'));
  const outPath = path.join(tempDir, path.basename(zipEntryPath));

  // Extract directly to disk to avoid buffering large iOS binaries in memory.
  execFileSyncFn('/usr/bin/unzip', ['-qq', '-o', '-j', archivePath, zipEntryPath, '-d', tempDir], {
    encoding: 'utf8',
    maxBuffer: 1024 * 1024
  });

  return outPath;
}

function detectAppleArchitectures(binaryPath, execFileSyncFn = execFileSync) {
  try {
    const lipoOutput = execFileSyncFn('/usr/bin/lipo', ['-info', binaryPath], { encoding: 'utf8' }).toLowerCase();
    return lipoOutput;
  } catch (_) {
    return execFileSyncFn('/usr/bin/file', ['-b', binaryPath], { encoding: 'utf8' }).toLowerCase();
  }
}

function validateIosArchiveUpload(filePath, options = {}) {
  const fs = options.fs || require('fs');
  const execFileSyncFn = options.execFileSync || execFileSync;

  const entries = listZipEntries(filePath, execFileSyncFn);
  if (!entries.some((entry) => entry.includes('.dSYM/'))) {
    throw new Error('iOS uploads must be compressed .xcarchive.zip files that contain a .dSYM.');
  }

  const mainBinaryEntry = findMainAppBinary(entries);
  if (!mainBinaryEntry) {
    throw new Error('iOS uploads must contain a main app binary under Products/Applications/*.app/.');
  }

  const extractedBinaryPath = extractZipEntryToTemp({
    archivePath: filePath,
    zipEntryPath: mainBinaryEntry,
    fs,
    execFileSyncFn
  });

  try {
    const architectureInfo = detectAppleArchitectures(extractedBinaryPath, execFileSyncFn);
    if (!architectureInfo.includes('arm64')) {
      throw new Error(`Only 64-bit ARM iOS apps are supported. Detected architectures: ${architectureInfo.trim()}`);
    }
  } finally {
    try {
      fs.rmSync(path.dirname(extractedBinaryPath), { recursive: true, force: true });
    } catch (_) {}
  }
}

function validateInputArtifact({ fs, filePath, artifact, execFileSyncFn = execFileSync }) {
  if (artifact.preUploadValidator) {
    artifact.preUploadValidator(filePath, { fs, execFileSync: execFileSyncFn });
  }
}

function validateDownloadedArtifact({ fs, outPath, artifact }) {
  const stats = fs.statSync(outPath);
  if (stats.size < artifact.minBytes) {
    const head = fs.readFileSync(outPath).slice(0, 1200).toString('utf8');
    throw new Error(`Downloaded file is unexpectedly small (${stats.size} bytes). First bytes:\n${head}`);
  }

  if (!artifact.isZipLike) return stats;

  const fd = fs.openSync(outPath, 'r');
  const magic = Buffer.alloc(2);
  fs.readSync(fd, magic, 0, 2, 0);
  fs.closeSync(fd);

  if (!(magic[0] === 0x50 && magic[1] === 0x4B)) {
    const head = fs.readFileSync(outPath).slice(0, 800).toString('utf8');
    throw new Error(`Downloaded file is not a valid ${artifact.label} archive (missing PK). First bytes:\n${head}`);
  }

  return stats;
}

function createDownloader({ http, fs, path, core, readStreamSnippet, safeUrlSummary }) {
  return async function downloadArtifact({
    signedUrl,
    inputFile,
    serverName,
    outputFile,
    artifact
  }) {
    const outPath = deriveOutputFilename({
      inputFile,
      serverName,
      outputFile,
      artifact,
      pathModule: path
    });

    core.info(`Downloading protected artifact to ${outPath}...`);
    core.info(`Signed URL (sanitized): ${safeUrlSummary(signedUrl)}`);

    const response = await http.get(signedUrl, {
      responseType: 'stream',
      maxRedirects: 10,
      proxy: false,
      headers: { Accept: '*/*' },
      validateStatus: () => true
    });

    const contentType = String(response.headers && response.headers['content-type'] ? response.headers['content-type'] : '');
    const contentLength = String(response.headers && response.headers['content-length'] ? response.headers['content-length'] : '');
    const finalUrl = response.request && response.request.res && response.request.res.responseUrl
      ? response.request.res.responseUrl
      : signedUrl;

    core.info(`Download response: status=${response.status} content-type="${contentType}" content-length="${contentLength}"`);
    core.info(`Final URL (sanitized): ${safeUrlSummary(finalUrl)}`);

    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Signed URL download failed HTTP ${response.status}. Body starts:\n${await readStreamSnippet(response.data)}`);
    }

    if (contentType.includes('text/html') || contentType.includes('application/xml') || contentType.includes('text/xml')) {
      throw new Error(`Signed URL returned ${contentType}, not a protected artifact. Body starts:\n${await readStreamSnippet(response.data)}`);
    }

    const writeStream = fs.createWriteStream(outPath);
    await new Promise((resolve, reject) => {
      response.data.pipe(writeStream);
      writeStream.on('finish', resolve);
      writeStream.on('error', reject);
    });

    const stats = validateDownloadedArtifact({
      fs,
      outPath,
      artifact
    });

    core.info(`Download complete: ${outPath} (${stats.size} bytes)`);
    return outPath;
  };
}

module.exports = {
  SUPPORTED_ARTIFACTS,
  cloneReadable,
  createDownloader,
  deriveOutputFilename,
  detectArtifactType,
  validateInputArtifact,
  validateDownloadedArtifact
};
