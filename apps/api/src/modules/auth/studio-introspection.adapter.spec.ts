import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { RequestListener } from 'node:http';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HttpsStudioIntrospectionAdapter, type StudioIntrospectionOptions } from './studio-introspection.adapter';

describe('Studio RFC 7662 transport', () => {
  const issuer = 'https://issuer.invalid';
  const claims = {
    active: true, token_use: 'access_token', token_type: 'Bearer', iss: issuer, aud: 'studio-api',
    client_id: 'native', sub: 'subject', sid: 'device-session', scope: 'studio:works:read',
    exp: 2_100_000_000, boundUserId: 'untrusted-response-field',
  };
  const resolveUserId = jest.fn();
  let config: StudioIntrospectionOptions;
  let server: Server;
  let handler: RequestListener;
  let count: number;
  const adapter = (overrides?: Partial<StudioIntrospectionOptions>) =>
    new HttpsStudioIntrospectionAdapter({ ...config, ...overrides });
  const reply = (data: unknown) => {
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    };
  };

  beforeAll(async () => {
    // Fresh loopback-only TLS fixture. No pre-existing key, trust store or external service required.
    const dir = mkdtempSync(join(tmpdir(), 'studio-rfc7662-'));
    try {
      const keyPath = join(dir, 'test.key');
      const certConfig = join(dir, 'test.cnf');
      writeFileSync(certConfig, '[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=ext\n' +
        '[dn]\nCN=loopback\n[ext]\nsubjectAltName=IP:127.0.0.1\n');
      const cert = execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes',
        '-keyout', keyPath, '-days', '1', '-config', certConfig], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      server = createServer({ key: readFileSync(keyPath), cert }, (req, res) => {
        count++;
        handler(req, res);
      });
      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
      const port = (server.address() as AddressInfo).port;
      config = {
        issuer, audience: claims.aud, clientId: claims.client_id,
        introspectionUrl: 'https://127.0.0.1:' + port + '/introspect', ca: cert,
        basicUsername: 'resource server', basicPassword: 'test:only', resolveUserId,
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  afterAll(async () => {
    if (server?.listening) await new Promise<void>(resolve => server.close(() => resolve()));
  });
  beforeEach(() => {
    count = 0;
    resolveUserId.mockReset().mockResolvedValue('local-owner');
    reply(claims);
  });

  it('posts a form with resource-server Basic auth and resolves the current account on every call', async () => {
    const observed: unknown[] = [];
    handler = async (req, res) => {
      let form = '';
      for await (const part of req) form += part;
      observed.push([req.method, req.url, req.headers.authorization, req.headers['content-type'],
        Object.fromEntries(new URLSearchParams(form))]);
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(claims));
    };
    const client = adapter();
    const token = 'opaque+/=';
    await expect(client.introspect(token)).resolves.toMatchObject({ sid: claims.sid, boundUserId: 'local-owner' });
    resolveUserId.mockResolvedValue(null);
    await expect(client.introspect(token)).resolves.toBeNull();
    expect(resolveUserId.mock.calls).toEqual([[issuer, claims.sub], [issuer, claims.sub]]);
    const wire = ['POST', '/introspect', 'Basic ' + Buffer.from('resource+server:test%3Aonly').toString('base64'),
      'application/x-www-form-urlencoded', { token, token_type_hint: 'access_token' }];
    expect(observed).toEqual([wire, wire]);
  });

  it.each([
    { active: false }, { token_use: 'refresh_token' }, { token_type: 'DPoP' }, { iss: 'untrusted' },
    { aud: 'web' }, { client_id: 'web' }, { exp: 0 }, { nbf: 4_000_000_000 },
    { sub: '' }, { sid: undefined }, { sid: ' ' }, { scope: ['studio:works:read'] },
  ])('rejects invalid claims before mapping %j', async override => {
    reply({ ...claims, ...override });
    await expect(adapter().introspect('opaque')).resolves.toBeNull();
    expect(resolveUserId).not.toHaveBeenCalled();
  });

  it('rejects non-opaque credentials and invalid registrations before opening a connection', async () => {
    for (const token of ['', 'header.payload.signature', 'h..iv.payload.tag', 'two tokens', 'x'.repeat(8193)]) {
      await expect(adapter().introspect(token)).resolves.toBeNull();
    }
    for (const introspectionUrl of ['http://example.invalid', 'https://a:b@example.invalid', 'https://a.invalid/#f']) {
      expect(() => adapter({ introspectionUrl })).toThrow();
    }
    expect(count).toBe(0);
  });

  it('verifies TLS, rejects redirects without following them, and hides upstream failures', async () => {
    await expect(adapter({ ca: undefined }).introspect('opaque')).rejects.toThrow('Studio introspection unavailable');
    expect(count).toBe(0);
    handler = (_req, res) => { res.writeHead(307, { location: '/elsewhere' }).end(); };
    await expect(adapter().introspect('opaque')).rejects.toThrow('Studio introspection unavailable');
    expect(count).toBe(1);
    resolveUserId.mockRejectedValue(new Error('sensitive mapping detail'));
    reply(claims);
    await expect(adapter().introspect('opaque')).rejects.toThrow(/^Studio introspection unavailable$/);
  });

  it('bounds streamed bytes and elapsed time even after receiving successful headers', async () => {
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.write(' '.repeat(65_536));
      res.end(JSON.stringify(claims));
    };
    await expect(adapter().introspect('opaque')).rejects.toThrow('Studio introspection unavailable');
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.write('{');
    };
    await expect(adapter({ timeoutMs: 200 }).introspect('opaque')).rejects.toThrow('Studio introspection unavailable');
    expect(resolveUserId).not.toHaveBeenCalled();
  });
});
