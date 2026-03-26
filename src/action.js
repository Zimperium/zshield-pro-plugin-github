const axios = require('axios');
const core = require('@actions/core');
const fs = require('fs');
const glob = require('glob');
const path = require('path');
const FormData = require('form-data');

const { createApiClient } = require('./lib/api');
const { createAuthManager } = require('./lib/auth');
const { normalizeInputs, readActionInputs } = require('./lib/config');
const { createDownloader } = require('./lib/artifacts');
const { createRuntimeFileResolver } = require('./lib/files');
const {
  formatAxiosError,
  readStreamSnippet,
  safeUrlSummary,
  sleep
} = require('./lib/helpers');
const { createWorkflowRunner } = require('./lib/workflow');

function createRuntime() {
  const auth = createAuthManager({
    http: axios,
    baseUrl: null,
    clientId: null,
    clientSecret: null,
    core
  });

  const runtime = {
    core,
    glob,
    fs,
    path,
    http: axios,
    createFormData: () => new FormData(),
    sleep,
    readStreamSnippet,
    safeUrlSummary
  };

  return { runtime, auth };
}

async function run() {
  const rawInputs = readActionInputs(core);
  const config = normalizeInputs(rawInputs, {
    workspace: process.env.GITHUB_WORKSPACE,
    cwd: process.cwd(),
    pathModule: path
  });

  const { runtime, auth } = createRuntime();
  auth.configure({
    baseUrl: config.baseUrl,
    clientId: config.clientId,
    clientSecret: config.clientSecret
  });

  const api = createApiClient({
    http: runtime.http,
    auth,
    baseUrl: config.baseUrl,
    core,
    fs,
    path,
    createFormData: runtime.createFormData
  });

  const resolveAppFile = createRuntimeFileResolver({
    glob: runtime.glob,
    maxFiles: config.maxMatchedFiles
  });

  const downloadArtifact = createDownloader({
    http: runtime.http,
    fs,
    path,
    core,
    readStreamSnippet,
    safeUrlSummary
  });

  const runner = createWorkflowRunner({
    core,
    api,
    resolveAppFile,
    downloadArtifact,
    sleep: runtime.sleep,
    fs
  });

  await runner.run(config);
}

run().catch((err) => core.setFailed(formatAxiosError(err)));
