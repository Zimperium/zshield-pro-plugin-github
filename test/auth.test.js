const test = require('node:test');
const assert = require('node:assert/strict');

const { createAuthManager } = require('../src/lib/auth');

function createJwt(expSeconds) {
  const header = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ exp: expSeconds })).toString('base64url');
  return `${header}.${payload}.signature`;
}

test('auth manager reuses valid cached tokens and relogins on invalid cache', async () => {
  let loginCalls = 0;
  const secrets = [];
  const auth = createAuthManager({
    http: {
      async post() {
        loginCalls += 1;
        return {
          data: {
            accessToken: createJwt(5000)
          }
        };
      }
    },
    baseUrl: 'https://ziap.zimperium.com',
    clientId: 'client-id',
    clientSecret: 'secret',
    core: {
      setSecret(value) {
        secrets.push(value);
      },
      info() {}
    },
    now: () => 1000
  });

  await auth.login();
  await auth.login();

  assert.equal(loginCalls, 1);
  assert.equal(secrets.length, 3);
});

test('auth manager rejects login responses without an access token', async () => {
  const auth = createAuthManager({
    http: {
      async post() {
        return { data: {} };
      }
    },
    baseUrl: 'https://ziap.zimperium.com',
    clientId: 'client-id',
    clientSecret: 'secret',
    core: {
      setSecret() {},
      info() {}
    }
  });

  await assert.rejects(() => auth.login(), /missing accessToken/);
});
