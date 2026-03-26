const { finalizeResolvedApp } = require('./config');
const { pollBuildUntilReady } = require('./polling');
const { buildProtectionRequest } = require('./protection');
const { resolveGroupSelection, resolveTeamId } = require('./resolution');
const { validateInputArtifact: defaultValidateInputArtifact } = require('./artifacts');

function createWorkflowRunner({ core, api, resolveAppFile, downloadArtifact, sleep, fs, validateInputArtifact = defaultValidateInputArtifact }) {
  return {
    async run(config) {
      core.debug(`Base URL: ${config.baseUrl}`);
      core.debug(`app pattern: ${config.appFilePattern}`);
      core.debug(`team: ${config.teamName}`);
      core.debug(`group: ${config.groupName}`);

      const appFile = await resolveAppFile(config.appFilePattern);
      const resolvedConfig = finalizeResolvedApp(config, appFile);
      validateInputArtifact({
        fs,
        filePath: resolvedConfig.appFile,
        artifact: resolvedConfig.artifact
      });

      const teams = await api.getTeams();
      const teamId = resolveTeamId(teams, resolvedConfig.teamName);
      core.info(`Resolved team "${resolvedConfig.teamName}" -> ${teamId}`);

      const groups = await api.getGroups();
      const group = resolveGroupSelection(groups, resolvedConfig.groupName, teamId);
      core.info(`Resolved ${group.scope}-scoped group "${resolvedConfig.groupName}" -> ${group.id}`);

      const protectionRequest = buildProtectionRequest(resolvedConfig, teamId, group.id);

      const certificateToSend = protectionRequest.signatureVerification && resolvedConfig.certificateFile
        ? resolvedConfig.certificateFile
        : null;

      if (resolvedConfig.certificateFile && !protectionRequest.signatureVerification) {
        core.info('certificate_file provided but signatureVerification not enabled in protection settings; certificate will be ignored');
      }

      core.info(`Submitting protection job for ${resolvedConfig.appFile}`);
      const submitResponse = await api.submitProtect(
        resolvedConfig.appFile,
        protectionRequest,
        certificateToSend
      );

      if (!submitResponse.buildId) {
        throw new Error(`Protect response missing buildId: ${JSON.stringify(submitResponse)}`);
      }

      const buildId = String(submitResponse.buildId);
      core.setOutput('build_id', buildId);

      await pollBuildUntilReady({
        buildId,
        getBuild: api.getBuild,
        sleep,
        timeoutMs: resolvedConfig.timeoutMs,
        pollIntervalMs: resolvedConfig.pollIntervalMs,
        onPoll(build) {
          core.info(`${new Date().toISOString()} - state=${build.state} protectedUrl=${build.protectedUrl ? 'present' : 'null'}`);
        }
      });

      const link = await api.getProtectedLink(buildId);
      core.info(`Protected artifact name: "${link.name || ''}"`);
      core.info(`Protected artifact signed URL: ${require('./helpers').safeUrlSummary(link.url)}`);

      core.setSecret(link.url);
      core.setOutput('protected_url', link.url);

      const protectedFile = await downloadArtifact({
        signedUrl: link.url,
        inputFile: resolvedConfig.appFile,
        serverName: link.name,
        outputFile: resolvedConfig.outputFile,
        artifact: resolvedConfig.artifact
      });

      core.setOutput('protected_file', protectedFile);
      core.info('zShield Pro Action Finished');
    }
  };
}

module.exports = {
  createWorkflowRunner
};
