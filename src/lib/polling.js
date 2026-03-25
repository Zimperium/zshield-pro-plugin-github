async function pollBuildUntilReady({
  buildId,
  getBuild,
  sleep,
  timeoutMs,
  pollIntervalMs,
  now = Date.now,
  onPoll = () => {}
}) {
  const start = now();

  while (now() - start < timeoutMs) {
    const build = await getBuild(buildId);
    if (!build || typeof build !== 'object') {
      throw new Error(`Unexpected build payload: ${JSON.stringify(build)}`);
    }

    onPoll(build);

    if (build.protectedUrl) return build;
    if (build.state === 'FAILED' || build.state === 'ERROR') {
      throw new Error(`zShield build failed: ${JSON.stringify(build)}`);
    }

    await sleep(pollIntervalMs);
  }

  throw new Error(`Timed out waiting for protected artifact after ${Math.round(timeoutMs / 60000)} minutes.`);
}

module.exports = {
  pollBuildUntilReady
};
