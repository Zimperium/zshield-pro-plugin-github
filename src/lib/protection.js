const fs = require('fs');

const DEFAULT_PROTECTION_REQUEST = {
  description: 'CI zShield Pro protection',
  signatureVerification: false,
  staticDexEncryption: true,
  resourceEncryption: true,
  metadataEncryption: true,
  codeObfuscation: false,
  runtimeProtection: true,
  autoScanBuild: true
};

function parseProtectionJson(source, jsonText) {
  try {
    return JSON.parse(jsonText);
  } catch (error) {
    throw new Error(`Invalid JSON in ${source}: ${error.message}`);
  }
}

function buildProtectionRequest(config, teamId, groupId, options = {}) {
  const fsModule = options.fs || fs;

  let request;
  if (config.protectionJsonFile) {
    request = parseProtectionJson(
      `app_protection_request_file (${config.protectionJsonFile})`,
      fsModule.readFileSync(config.protectionJsonFile, 'utf8')
    );
  } else if (config.protectionJsonInline) {
    request = parseProtectionJson('app_protection_request', config.protectionJsonInline);
  } else {
    request = { ...DEFAULT_PROTECTION_REQUEST };
  }

  return {
    ...request,
    teamId,
    groupId
  };
}

module.exports = {
  DEFAULT_PROTECTION_REQUEST,
  buildProtectionRequest
};
