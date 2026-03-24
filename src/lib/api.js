function createApiClient({ http, auth, baseUrl, core, fs, path, createFormData }) {
  async function authorizedHeaders(extraHeaders = {}) {
    const login = await auth.login();
    return {
      ...extraHeaders,
      Authorization: `Bearer ${login.accessToken}`
    };
  }

  async function getTeams() {
    const response = await http.get(`${baseUrl}/api/auth/public/v1/teams`, {
      headers: await authorizedHeaders()
    });

    if (!response.data || !Array.isArray(response.data.content)) {
      throw new Error(`Unexpected teams response: ${JSON.stringify(response.data)}`);
    }

    return response.data.content;
  }

  async function getGroups() {
    const response = await http.get(`${baseUrl}/api/mtd-policy/public/v1/groups`, {
      headers: await authorizedHeaders()
    });

    if (!Array.isArray(response.data)) {
      throw new Error(`Unexpected groups response: ${JSON.stringify(response.data)}`);
    }

    return response.data;
  }

  async function submitProtect(filePath, protectionRequest, certificateFile) {
    const form = createFormData();
    form.append('file', fs.createReadStream(filePath));
    form.append('appProtectionRequest', JSON.stringify(protectionRequest), {
      contentType: 'application/json'
    });

    if (certificateFile) {
      if (!fs.existsSync(certificateFile)) {
        throw new Error(`Certificate file not found: ${certificateFile}`);
      }
      if (path.extname(certificateFile).toLowerCase() !== '.der') {
        throw new Error('Certificate must be in .der format (DER-encoded). Provide a .der file, not .pem');
      }
      form.append('certificateFile', fs.createReadStream(certificateFile), {
        filename: path.basename(certificateFile),
        contentType: 'application/x-x509-ca-cert'
      });
    }

    const response = await http.post(`${baseUrl}/api/zapp/public/v1/builds/protect`, form, {
      headers: await authorizedHeaders(form.getHeaders()),
      maxBodyLength: Infinity,
      maxContentLength: Infinity
    });

    if (!response.data || typeof response.data !== 'object') {
      throw new Error(`Unexpected protect response: ${JSON.stringify(response.data)}`);
    }

    return response.data;
  }

  async function getBuild(buildId) {
    const response = await http.get(`${baseUrl}/api/zapp/public/v1/builds/${buildId}`, {
      headers: await authorizedHeaders()
    });

    if (!response.data || typeof response.data !== 'object') {
      throw new Error(`Unexpected build response: ${JSON.stringify(response.data)}`);
    }

    return response.data;
  }

  async function getProtectedLink(buildId) {
    const response = await http.get(`${baseUrl}/api/zapp/public/v1/builds/${buildId}/protected`, {
      headers: await authorizedHeaders({ Accept: 'application/json' })
    });

    if (!response.data || !response.data.url) {
      throw new Error(`Unexpected /protected response: ${JSON.stringify(response.data)}`);
    }

    return response.data;
  }

  return {
    getBuild,
    getGroups,
    getProtectedLink,
    getTeams,
    submitProtect
  };
}

module.exports = {
  createApiClient
};
