const test = require('node:test');
const assert = require('node:assert/strict');

const { createWorkflowRunner } = require('../src/lib/workflow');

function createCoreRecorder() {
  const outputs = {};
  const infoMessages = [];
  const secrets = [];

  return {
    core: {
      debug() {},
      info(message) {
        infoMessages.push(message);
      },
      setOutput(name, value) {
        outputs[name] = value;
      },
      setSecret(value) {
        secrets.push(value);
      }
    },
    outputs,
    infoMessages,
    secrets
  };
}

test('workflow runner executes the happy path end to end with injected dependencies', async () => {
  const recorder = createCoreRecorder();
  const calls = [];

  const runner = createWorkflowRunner({
    core: recorder.core,
    api: {
      async getTeams() {
        calls.push('getTeams');
        return [{ id: 'team-1', name: 'Apps' }];
      },
      async getGroups() {
        calls.push('getGroups');
        return [{ id: 'group-1', name: 'Default Group', team: { id: 'team-1' } }];
      },
      async submitProtect(file, request, certificate) {
        calls.push(['submitProtect', file, request.signatureVerification, certificate]);
        return { buildId: 'build-123' };
      },
      async getBuild() {
        calls.push('getBuild');
        return { state: 'COMPLETED', protectedUrl: 'https://signed.example/file' };
      },
      async getProtectedLink() {
        calls.push('getProtectedLink');
        return { name: 'Protected Build.xcarchive.zip', url: 'https://signed.example/file' };
      }
    },
    async resolveAppFile() {
      calls.push('resolveAppFile');
      return '/tmp/app.xcarchive.zip';
    },
    async downloadArtifact(input) {
      calls.push(['downloadArtifact', input.artifact.extension, input.serverName]);
      return 'Protected_Build.xcarchive.zip';
    },
    async sleep() {},
    validateInputArtifact(input) {
      calls.push(['validateInputArtifact', input.artifact.extension, input.filePath]);
    },
    fs: {
      mkdtempSync() {
        return '/tmp/zshield-ios-123';
      },
      writeFileSync() {},
      unlinkSync() {},
      rmdirSync() {}
    }
  });

  await runner.run({
    baseUrl: 'https://ziap.zimperium.com',
    appFilePattern: '*.xcarchive.zip',
    teamName: 'Apps',
    groupName: 'Default Group',
    protectionJsonInline: '{"signatureVerification":false}',
    protectionJsonFile: '',
    certificateFile: '',
    outputFile: '',
    timeoutMs: 30000,
    pollIntervalMs: 1000
  });

  assert.equal(recorder.outputs.build_id, 'build-123');
  assert.equal(recorder.outputs.protected_url, 'https://signed.example/file');
  assert.equal(recorder.outputs.protected_file, 'Protected_Build.xcarchive.zip');
  assert.equal(recorder.secrets.includes('https://signed.example/file'), true);
  assert.deepEqual(calls[0], 'resolveAppFile');
});

test('workflow runner ignores certificate file unless signature verification is enabled', async () => {
  const recorder = createCoreRecorder();
  let certificateArg = 'unset';

  const runner = createWorkflowRunner({
    core: recorder.core,
    api: {
      async getTeams() {
        return [{ id: 'team-1', name: 'Apps' }];
      },
      async getGroups() {
        return [{ id: 'group-1', name: 'Default Group', team: { id: 'team-1' } }];
      },
      async submitProtect(file, request, certificate) {
        certificateArg = certificate;
        return { buildId: 'build-1' };
      },
      async getBuild() {
        return { state: 'COMPLETED', protectedUrl: 'https://signed.example/file' };
      },
      async getProtectedLink() {
        return { name: 'Protected Build.apk', url: 'https://signed.example/file' };
      }
    },
    async resolveAppFile() {
      return '/tmp/app.apk';
    },
    async downloadArtifact() {
      return 'Protected_Build.apk';
    },
    async sleep() {}
  });

  await runner.run({
    baseUrl: 'https://ziap.zimperium.com',
    appFilePattern: '*.apk',
    teamName: 'Apps',
    groupName: 'Default Group',
    protectionJsonInline: '{"signatureVerification":false}',
    protectionJsonFile: '',
    certificateFile: '/tmp/cert.der',
    outputFile: '',
    timeoutMs: 30000,
    pollIntervalMs: 1000
  });

  assert.equal(certificateArg, null);
  assert.equal(
    recorder.infoMessages.some((message) => message.includes('certificate_file provided but signatureVerification not enabled')),
    true
  );
});
