const test = require('node:test');
const assert = require('node:assert/strict');

const { pollBuildUntilReady } = require('../src/lib/polling');

test('pollBuildUntilReady resolves when protectedUrl appears', async () => {
  const builds = [
    { state: 'PROCESSING', protectedUrl: null },
    { state: 'COMPLETED', protectedUrl: 'https://signed.example/file' }
  ];
  let time = 0;

  const build = await pollBuildUntilReady({
    buildId: 'build-1',
    async getBuild() {
      return builds.shift();
    },
    async sleep() {
      time += 5000;
    },
    timeoutMs: 30000,
    pollIntervalMs: 5000,
    now: () => time
  });

  assert.equal(build.state, 'COMPLETED');
});

test('pollBuildUntilReady fails on error states and malformed payloads', async () => {
  await assert.rejects(
    () =>
      pollBuildUntilReady({
        buildId: 'build-2',
        async getBuild() {
          return { state: 'FAILED' };
        },
        async sleep() {},
        timeoutMs: 10000,
        pollIntervalMs: 1000
      }),
    /zShield build failed/
  );

  await assert.rejects(
    () =>
      pollBuildUntilReady({
        buildId: 'build-3',
        async getBuild() {
          return null;
        },
        async sleep() {},
        timeoutMs: 10000,
        pollIntervalMs: 1000
      }),
    /Unexpected build payload/
  );
});

test('pollBuildUntilReady times out after the configured window', async () => {
  let time = 0;

  await assert.rejects(
    () =>
      pollBuildUntilReady({
        buildId: 'build-4',
        async getBuild() {
          return { state: 'PROCESSING', protectedUrl: null };
        },
        async sleep() {
          time += 60000;
        },
        timeoutMs: 120000,
        pollIntervalMs: 60000,
        now: () => time
      }),
    /Timed out waiting for protected artifact/
  );
});
