const test = require('node:test');
const assert = require('node:assert/strict');

const { finalizeResolvedApp, normalizeInputs } = require('../src/lib/config');

test('normalizeInputs normalizes URL, parses numbers, and resolves file inputs', () => {
  const config = normalizeInputs(
    {
      consoleUrl: 'https://zc202.zimperium.com/',
      clientId: 'client-id',
      clientSecret: 'client-secret',
      appFilePattern: 'dist/*.apk',
      teamName: 'Apps',
      groupName: 'Default Group',
      protectionJsonInline: '{"runtimeProtection":true}',
      protectionJsonFile: 'policy.json',
      certificateFile: 'cert.der',
      timeoutMinutes: '7',
      pollIntervalSeconds: '9',
      outputFile: 'protected.apk'
    },
    {
      workspace: '/workspace',
      cwd: '/workspace/repo'
    }
  );

  assert.equal(config.baseUrl, 'https://zc202.zimperium.com');
  assert.equal(config.timeoutMinutes, 7);
  assert.equal(config.pollIntervalSeconds, 9);
  assert.equal(config.protectionJsonFile, '/workspace/policy.json');
  assert.equal(config.certificateFile, '/workspace/cert.der');
  assert.equal(config.timeoutMs, 420000);
  assert.equal(config.pollIntervalMs, 9000);
});

test('normalizeInputs rejects invalid URL and numeric values', () => {
  assert.throws(
    () =>
      normalizeInputs({
        consoleUrl: 'ziap.zimperium.com',
        clientId: 'a',
        clientSecret: 'b',
        appFilePattern: '*.apk',
        teamName: 'Apps',
        groupName: 'Default',
        timeoutMinutes: '5',
        pollIntervalSeconds: '5'
      }),
    /console_url must include scheme/
  );

  assert.throws(
    () =>
      normalizeInputs({
        consoleUrl: 'https://ziap.zimperium.com',
        clientId: 'a',
        clientSecret: 'b',
        appFilePattern: '*.apk',
        teamName: 'Apps',
        groupName: 'Default',
        timeoutMinutes: 'abc',
        pollIntervalSeconds: '5'
      }),
    /timeout_minutes must be a positive integer/
  );
});

test('finalizeResolvedApp annotates supported artifact type', () => {
  const resolved = finalizeResolvedApp(
    {
      appFilePattern: '*.xcarchive.zip'
    },
    '/tmp/MyApp.xcarchive.zip'
  );

  assert.equal(resolved.appFile, '/tmp/MyApp.xcarchive.zip');
  assert.equal(resolved.artifact.extension, '.xcarchive.zip');
});
