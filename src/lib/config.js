const path = require('path');

const { detectArtifactType } = require('./artifacts');
const { ensureAbs, normalizeBaseUrl, parsePositiveInt } = require('./helpers');

const MAX_MATCHED_FILES = 5;

function readActionInputs(core) {
  return {
    consoleUrl: core.getInput('console_url', { required: true }),
    clientId: core.getInput('client_id', { required: true }),
    clientSecret: core.getInput('client_secret', { required: true }),
    appFilePattern: core.getInput('app_file', { required: true }),
    teamName: core.getInput('team_name', { required: true }),
    groupName: core.getInput('group_name', { required: true }),
    protectionJsonInline: core.getInput('app_protection_request'),
    protectionJsonFile: core.getInput('app_protection_request_file'),
    certificateFile: core.getInput('certificate_file'),
    timeoutMinutes: core.getInput('timeout_minutes'),
    pollIntervalSeconds: core.getInput('poll_interval_seconds'),
    outputFile: core.getInput('output_file')
  };
}

function normalizeInputs(rawInputs, options = {}) {
  const pathModule = options.pathModule || path;
  const timeoutMinutes = parsePositiveInt(rawInputs.timeoutMinutes, 'timeout_minutes', 60);
  const pollIntervalSeconds = parsePositiveInt(rawInputs.pollIntervalSeconds, 'poll_interval_seconds', 15);

  return {
    consoleUrl: rawInputs.consoleUrl,
    baseUrl: normalizeBaseUrl(rawInputs.consoleUrl),
    clientId: rawInputs.clientId,
    clientSecret: rawInputs.clientSecret,
    appFilePattern: rawInputs.appFilePattern,
    teamName: rawInputs.teamName,
    groupName: rawInputs.groupName,
    protectionJsonInline: rawInputs.protectionJsonInline,
    protectionJsonFile: rawInputs.protectionJsonFile
      ? ensureAbs(rawInputs.protectionJsonFile, {
          workspace: options.workspace,
          cwd: options.cwd,
          pathModule
        })
      : '',
    certificateFile: rawInputs.certificateFile
      ? ensureAbs(rawInputs.certificateFile, {
          workspace: options.workspace,
          cwd: options.cwd,
          pathModule
        })
      : '',
    outputFile: rawInputs.outputFile,
    timeoutMinutes,
    pollIntervalSeconds,
    timeoutMs: timeoutMinutes * 60 * 1000,
    pollIntervalMs: pollIntervalSeconds * 1000,
    maxMatchedFiles: MAX_MATCHED_FILES
  };
}

function finalizeResolvedApp(config, filePath) {
  const artifact = detectArtifactType(filePath);
  return {
    ...config,
    appFile: filePath,
    artifact
  };
}

module.exports = {
  finalizeResolvedApp,
  MAX_MATCHED_FILES,
  normalizeInputs,
  readActionInputs
};
