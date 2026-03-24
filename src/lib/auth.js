const { base64UrlDecodeToJson } = require('./helpers');

function createAuthManager({ http, baseUrl, clientId, clientSecret, core, now = Date.now }) {
  let state = {
    baseUrl,
    clientId,
    clientSecret,
    loginResponse: null
  };

  function configure(nextState) {
    state = {
      ...state,
      ...nextState
    };
  }

  async function login() {
    core.setSecret(state.clientSecret);

    if (state.loginResponse && state.loginResponse.accessToken) {
      try {
        const parts = state.loginResponse.accessToken.split('.');
        if (parts.length >= 2) {
          const claims = base64UrlDecodeToJson(parts[1]);
          if (claims.exp && now() < claims.exp * 1000) {
            return state.loginResponse;
          }
        }
      } catch (_) {
        state.loginResponse = null;
      }
    }

    const response = await http.post(
      `${state.baseUrl}/api/auth/v1/api_keys/login`,
      { clientId: state.clientId, secret: state.clientSecret },
      { headers: { 'Content-Type': 'application/json' } }
    );

    state.loginResponse = response.data;
    if (!state.loginResponse || !state.loginResponse.accessToken) {
      throw new Error(`Login response missing accessToken: ${JSON.stringify(response.data)}`);
    }

    core.setSecret(state.loginResponse.accessToken);
    core.info('Authentication successful');
    return state.loginResponse;
  }

  return {
    configure,
    login
  };
}

module.exports = {
  createAuthManager
};
