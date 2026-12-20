import Provider from 'oidc-provider';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const suiteDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(suiteDir, '..', '..');
const { chromium } = createRequire(path.join(repoRoot, 'apps/web/package.json'))('@playwright/test');

const listen = (server) =>
  new Promise((resolve, reject) =>
    server.once('error', reject).listen(0, '127.0.0.1', () => resolve(server.address().port))
  );

const nextLineWithTimeout = (iterator, timeoutMs) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Native login output timeout')), timeoutMs);
    iterator.next().then(
      (result) => {
        clearTimeout(timer);
        resolve(result.value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });

const scope = 'studio:self:read studio:works:read studio:works:submit';
const clientId = 'studio-native';
const audience = 'https://studio.local.invalid';
const resource = 'studio-resource';

export async function start(register, runtimeDir) {
  assert(typeof runtimeDir === 'string' && path.isAbsolute(runtimeDir), 'runtimeDir required');

  const tls = {
    key: readFileSync(path.join(runtimeDir, 'key.pem')),
    cert: readFileSync(path.join(runtimeDir, 'cert.pem')),
  };
  const secret = randomBytes(32).toString('hex');
  const server = createServer(tls);
  const issuer = 'https://localhost:' + (await listen(server));

  const provider = new Provider(issuer, {
    clients: [
      {
        client_id: clientId,
        application_type: 'native',
        token_endpoint_auth_method: 'none',
        redirect_uris: ['http://127.0.0.1/oauth/callback'],
        grant_types: ['authorization_code'],
        response_types: ['code'],
      },
      {
        client_id: resource,
        client_secret: secret,
        token_endpoint_auth_method: 'client_secret_basic',
        introspection_endpoint_auth_method: 'client_secret_basic',
        redirect_uris: [],
        response_types: [],
        grant_types: ['client_credentials'],
      },
    ],
    cookies: { keys: [randomBytes(32).toString('hex')] },
    pkce: { required: () => true },
    features: {
      clientCredentials: { enabled: true },
      claimsParameter: { enabled: true },
      introspection: {
        enabled: true,
        allowedPolicy: (_ctx, client, token) =>
          client.clientId === resource && token.clientId === clientId,
      },
      revocation: { enabled: true },
      resourceIndicators: {
        enabled: true,
        defaultResource: () => audience,
        getResourceServerInfo: (_ctx, indicator) => {
          assert.equal(indicator, audience);
          return { audience, scope, accessTokenFormat: 'opaque', accessTokenTTL: 300 };
        },
      },
    },
    findAccount: async (_ctx, sub) =>
      sub === 'synthetic' ? { accountId: sub, claims: async () => ({ sub }) } : undefined,
    extraTokenClaims: async (_ctx, token) => {
      if (token.kind === 'AccessToken') {
        assert(token.sid);
        await register(issuer, token.accountId, token.sid, token.scope);
        return { token_use: 'access_token' };
      }
      return undefined;
    },
  });

  // Never log raw provider messages (may contain OAuth parameters or sensitive details).
  provider.on('server_error', (_ctx, err) =>
    console.error('FAIL oidc-provider', err?.name || 'Error')
  );
  server.on('request', provider.callback());

  const post = async (endpointPath, data, auth = false) => {
    const headers = auth
      ? { Authorization: 'Basic ' + Buffer.from(resource + ':' + secret).toString('base64') }
      : {};
    const res = await fetch(issuer + endpointPath, {
      method: 'POST',
      redirect: 'error',
      headers,
      body: new URLSearchParams(data),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error('OAuth ' + res.status + ' ' + String(body?.error ?? 'unknown'));
    }
    return body;
  };

  async function login() {
    const spki = createHash('sha256')
      .update(new X509Certificate(tls.cert).publicKey.export({ type: 'spki', format: 'der' }))
      .digest('base64');
    const browser = await chromium.launch({
      args: ['--ignore-certificate-errors-spki-list=' + spki],
    });
    const proc = spawn(
      path.join(runtimeDir, 'login'),
      [issuer, clientId, audience, path.join(runtimeDir, 'cert.der')],
      {
        stdio: ['ignore', 'pipe', 'inherit'],
        env: {
          PATH: process.env.PATH ?? '',
          LANG: 'en_US.UTF-8',
          NO_PROXY: '127.0.0.1,localhost',
          no_proxy: '127.0.0.1,localhost',
        },
      }
    );
    const rl = createInterface({ input: proc.stdout });
    const lines = rl[Symbol.asyncIterator]();
    try {
      const dest = await nextLineWithTimeout(lines, 15000);
      assert(dest && dest.startsWith(issuer + '/auth?'), 'Expected loopback OIDC authorization URL');
      const authUrl = new URL(dest);
      assert.equal(authUrl.searchParams.get('response_type'), 'code');
      assert.equal(authUrl.searchParams.get('client_id'), clientId);
      assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
      const redirectUri = new URL(authUrl.searchParams.get('redirect_uri') || '');
      assert.equal(redirectUri.protocol, 'http:');
      assert.equal(redirectUri.hostname, '127.0.0.1');
      assert.equal(redirectUri.pathname, '/oauth/callback');
      assert(/^\d{1,5}$/.test(redirectUri.port) && Number(redirectUri.port) > 0);

      const page = await browser.newPage();
      page.setDefaultTimeout(5000);
      await page.route('**/*', (route) => {
        try {
          const host = new URL(route.request().url()).hostname;
          return host === 'localhost' || host === '127.0.0.1' ? route.continue() : route.abort();
        } catch {
          return route.abort();
        }
      });
      await page.goto(dest);
      if (!(await page.locator('[name=login]').count())) {
        throw new Error('OIDC synthetic login form missing');
      }
      await page.fill('[name=login]', 'synthetic');
      await page.fill('[name=password]', 'test-only');
      await page.click('button[type=submit]');
      await page.click('form:has([value=consent]) button[type=submit]');

      const token = await nextLineWithTimeout(lines, 15000);
      assert(typeof token === 'string' && token.length > 0, 'Expected opaque device access token');
      const claims = await post('/token/introspection', { token }, true);
      assert(
        claims.active &&
          claims.sid &&
          claims.sub === 'synthetic' &&
          claims.aud === audience &&
          claims.token_use === 'access_token'
      );
      console.log(
        'PASS browser consent -> Swift listener + TLS/PKCE -> opaque token -> authenticated introspection',
        claims.scope
      );
      return token;
    } finally {
      rl.close();
      try {
        proc.kill('SIGTERM');
      } catch {
        // already exited
      }
      await browser.close().catch(() => {});
    }
  }

  return {
    tls,
    issuer,
    audience,
    clientId,
    secret,
    resource,
    login,
    close() {
      server.closeAllConnections?.();
      server.close();
    },
  };
}
