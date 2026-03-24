const { PassThrough } = require('stream');

const SUPPORTED_ARTIFACTS = {
  '.apk': { extension: '.apk', label: 'Android APK', isZipLike: true, minBytes: 10000 },
  '.aab': { extension: '.aab', label: 'Android App Bundle', isZipLike: true, minBytes: 10000 },
  '.ipa': { extension: '.ipa', label: 'iOS IPA', isZipLike: true, minBytes: 10000 }
};

function detectArtifactType(filePath, pathModule = require('path')) {
  const extension = pathModule.extname(filePath).toLowerCase();
  const artifact = SUPPORTED_ARTIFACTS[extension];
  if (!artifact) {
    throw new Error(`Unsupported app file type "${extension || '<none>'}". Supported: .apk, .aab, .ipa`);
  }
  return artifact;
}

function deriveOutputFilename({ inputFile, serverName, outputFile, artifact, pathModule = require('path') }) {
  const baseName = pathModule.basename(inputFile, pathModule.extname(inputFile));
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
  validateDownloadedArtifact
};
