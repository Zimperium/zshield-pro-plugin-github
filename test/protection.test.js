const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DEFAULT_PROTECTION_REQUEST,
  buildProtectionRequest
} = require('../src/lib/protection');

test('buildProtectionRequest prefers file config over inline config', () => {
  const request = buildProtectionRequest(
    {
      protectionJsonInline: '{"description":"inline"}',
      protectionJsonFile: '/tmp/policy.json'
    },
    'team-1',
    'group-1',
    {
      fs: {
        readFileSync(filePath) {
          assert.equal(filePath, '/tmp/policy.json');
          return '{"description":"file","signatureVerification":true}';
        }
      }
    }
  );

  assert.equal(request.description, 'file');
  assert.equal(request.signatureVerification, true);
  assert.equal(request.teamId, 'team-1');
  assert.equal(request.groupId, 'group-1');
});

test('buildProtectionRequest falls back to inline config and default config', () => {
  const inlineRequest = buildProtectionRequest(
    {
      protectionJsonInline: '{"runtimeProtection":false}'
    },
    'team-2',
    'group-2'
  );

  assert.equal(inlineRequest.runtimeProtection, false);

  const defaultRequest = buildProtectionRequest({}, 'team-3', 'group-3');
  assert.equal(defaultRequest.description, DEFAULT_PROTECTION_REQUEST.description);
  assert.equal(defaultRequest.autoScanBuild, true);
});

test('buildProtectionRequest surfaces invalid JSON source clearly', () => {
  assert.throws(
    () =>
      buildProtectionRequest(
        {
          protectionJsonInline: '{bad json}'
        },
        'team',
        'group'
      ),
    /Invalid JSON in app_protection_request/
  );
});
