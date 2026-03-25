const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Readable } = require('stream');

const {
  SUPPORTED_ARTIFACTS,
  createDownloader,
  deriveOutputFilename,
  detectArtifactType,
  validateDownloadedArtifact
} = require('../src/lib/artifacts');

function createTempFile(name, content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zshield-artifact-'));
  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, content);
  return filePath;
}

test('detectArtifactType and deriveOutputFilename handle Android and iOS artifacts', () => {
  assert.equal(detectArtifactType('/tmp/app.apk').label, 'Android APK');
  assert.equal(detectArtifactType('/tmp/app.ipa').label, 'iOS IPA');
  assert.throws(() => detectArtifactType('/tmp/app.xcarchive'), /Unsupported app file type/);

  const derived = deriveOutputFilename({
    inputFile: '/tmp/My App.ipa',
    serverName: '',
    outputFile: '',
    artifact: SUPPORTED_ARTIFACTS['.ipa'],
    pathModule: path
  });

  assert.equal(derived, 'My App_zshield_protected.ipa');
});

test('validateDownloadedArtifact rejects small or malformed archives', () => {
  const smallPath = createTempFile('small.apk', Buffer.from('PKsmall'));
  assert.throws(
    () =>
      validateDownloadedArtifact({
        fs,
        outPath: smallPath,
        artifact: SUPPORTED_ARTIFACTS['.apk']
      }),
    /unexpectedly small/
  );

  const invalidPath = createTempFile('invalid.ipa', Buffer.alloc(12000, 'A'));
  assert.throws(
    () =>
      validateDownloadedArtifact({
        fs,
        outPath: invalidPath,
        artifact: SUPPORTED_ARTIFACTS['.ipa']
      }),
    /missing PK/
  );
});

test('downloader handles success and response validation', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zshield-download-'));
  const currentDir = process.cwd();
  process.chdir(tempDir);

  try {
    const downloader = createDownloader({
      http: {
        async get() {
          const data = Buffer.concat([Buffer.from('PK'), Buffer.alloc(12000, 0x41)]);
          return {
            status: 200,
            headers: {
              'content-type': 'application/octet-stream',
              'content-length': String(data.length)
            },
            request: {
              res: {
                responseUrl: 'https://download.example/path/file.ipa'
              }
            },
            data: Readable.from(data)
          };
        }
      },
      fs,
      path,
      core: {
        info() {}
      },
      readStreamSnippet: async (stream) => {
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        return Buffer.concat(chunks).toString('utf8');
      },
      safeUrlSummary(url) {
        return url;
      }
    });

    const outPath = await downloader({
      signedUrl: 'https://signed.example/file',
      inputFile: '/tmp/MyApp.ipa',
      serverName: 'Signed Output.ipa',
      outputFile: '',
      artifact: SUPPORTED_ARTIFACTS['.ipa']
    });

    assert.equal(outPath, 'Signed_Output.ipa');
    assert.equal(fs.existsSync(path.join(tempDir, outPath)), true);

    const failingDownloader = createDownloader({
      http: {
        async get() {
          return {
            status: 403,
            headers: {
              'content-type': 'text/plain'
            },
            request: {},
            data: Readable.from('forbidden')
          };
        }
      },
      fs,
      path,
      core: {
        info() {}
      },
      readStreamSnippet: async (stream) => {
        const chunks = [];
        for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        return Buffer.concat(chunks).toString('utf8');
      },
      safeUrlSummary(url) {
        return url;
      }
    });

    await assert.rejects(
      () =>
        failingDownloader({
          signedUrl: 'https://signed.example/file',
          inputFile: '/tmp/MyApp.apk',
          serverName: '',
          outputFile: '',
          artifact: SUPPORTED_ARTIFACTS['.apk']
        }),
      /Signed URL download failed HTTP 403/
    );
  } finally {
    process.chdir(currentDir);
  }
});
