import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';

import { MAX_BODY_BYTES, parseTarget, runPreflight, validateTarget } from './studio-preflight.mjs';

const GOOD_CAPABILITIES = {
  protocolVersion: 1,
  deviceLoginEnabled: false,
  exactReceiptsEnabled: false,
  newSubmissionsEnabled: false,
};

async function startStub(handler) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function goodHandler(overrides = {}) {
  return (req, res) => {
    if (req.url === '/api/v1/studio/capabilities') {
      const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', ...overrides.capabilityHeaders };
      res.writeHead(200, headers);
      res.end(JSON.stringify(overrides.capabilities ?? GOOD_CAPABILITIES));
    } else if (req.url === '/api/v1/auth/studio-devices') {
      res.writeHead(overrides.devicesStatus ?? 401, { 'cache-control': 'no-store' });
      res.end('{}');
    } else if (req.url === '/api/v1/site/topics/studio/works') {
      res.writeHead(overrides.worksStatus ?? 200, { 'content-type': 'application/json', 'cache-control': 'no-store', ...overrides.worksHeaders });
      res.end('[]');
    } else {
      res.writeHead(404);
      res.end();
    }
  };
}

async function runAgainst(handler, options = {}) {
  const stub = await startStub(handler);
  try {
    return await runPreflight({ origin: stub.origin, topicKey: 'studio', ...options });
  } finally {
    await stub.close();
  }
}

test('conforming local service passes all three checks', async () => {
  const results = await runAgainst(goodHandler());
  assert.deepEqual(results.map((r) => r.ok), [true, true, true]);
});

test('any device capability enabled fails the check', async () => {
  const results = await runAgainst(goodHandler({ capabilities: { ...GOOD_CAPABILITIES, deviceLoginEnabled: true } }));
  assert.equal(results[0].ok, false);
  assert.match(results[0].detail, /deviceLoginEnabled must be false/);
  assert.deepEqual([results[1].ok, results[2].ok], [true, true]);
});

test('unexpected protocol version fails the check', async () => {
  const results = await runAgainst(goodHandler({ capabilities: { ...GOOD_CAPABILITIES, protocolVersion: 2 } }));
  assert.equal(results[0].ok, false);
  assert.match(results[0].detail, /protocolVersion must be 1/);
});

test('missing protocol version fails the check', async () => {
  const results = await runAgainst(goodHandler({ capabilities: { deviceLoginEnabled: false } }));
  assert.equal(results[0].ok, false);
});

test('anonymous device list returning 200 fails', async () => {
  const results = await runAgainst(goodHandler({ devicesStatus: 200 }));
  assert.equal(results[1].ok, false);
  assert.match(results[1].detail, /HTTP 200/);
});

test('public works without no-store fails', async () => {
  const results = await runAgainst(goodHandler({ worksHeaders: { 'cache-control': 'public, max-age=60' } }));
  assert.equal(results[2].ok, false);
  assert.match(results[2].detail, /no-store/);
});

test('public works non-200 fails', async () => {
  const results = await runAgainst(goodHandler({ worksStatus: 404 }));
  assert.equal(results[2].ok, false);
});

test('redirects are refused, never followed', async () => {
  const evil = await startStub((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ...GOOD_CAPABILITIES, deviceLoginEnabled: true }));
  });
  try {
    const { port } = new URL(evil.origin);
    const results = await runAgainst((req, res) => {
      if (req.url === '/api/v1/studio/capabilities') {
        res.writeHead(302, { location: `http://127.0.0.1:${port}/api/v1/studio/capabilities` });
        res.end();
      } else {
        goodHandler()(req, res);
      }
    });
    assert.equal(results[0].ok, false);
    assert.match(results[0].detail, /redirect-refused/);
    // 其余检查仍打到原 stub，证明没有跟随到重定向目标。
    assert.equal(results[2].ok, true);
  } finally {
    await evil.close();
  }
});

test('oversized capabilities body fails instead of being trusted', async () => {
  const results = await runAgainst((req, res) => {
    if (req.url === '/api/v1/studio/capabilities') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(`{"pad":"${'x'.repeat(MAX_BODY_BYTES)}"}`);
    } else {
      goodHandler()(req, res);
    }
  });
  assert.equal(results[0].ok, false);
  assert.match(results[0].detail, /response-too-large/);
});

test('stalled service fails on timeout', async () => {
  const results = await runAgainst((req, res) => {
    if (req.url === '/api/v1/studio/capabilities') return; // 永不响应
    goodHandler()(req, res);
  }, { timeoutMs: 100 });
  assert.equal(results[0].ok, false);
});

test('unreachable service fails cleanly', async () => {
  const stub = await startStub(goodHandler());
  const { origin } = stub;
  await stub.close();
  const results = await runPreflight({ origin, topicKey: 'studio', timeoutMs: 200 });
  assert.deepEqual(results.map((r) => r.ok), [false, false, false]);
});

test('parseTarget rejects non-loopback, credentials and malformed targets', () => {
  const bad = [
    ['https://127.0.0.1:8080'],
    ['http://localhost:8080'],
    ['http://127.1:8080'],
    ['http://2130706433:8080'],
    ['http://0.0.0.0:8080'],
    ['http://example.com:8080'],
    ['http://user:pass@127.0.0.1:8080'],
    ['http://127.0.0.1'],
    ['http://127.0.0.1:8080/api'],
    ['http://127.0.0.1:8080?x=1'],
    ['not-a-url'],
    [],
    ['http://127.0.0.1:8080', '--topic', 'BAD KEY'],
    ['http://127.0.0.1:8080', '--bogus'],
  ];
  for (const argv of bad) {
    assert.throws(() => parseTarget(argv), undefined, JSON.stringify(argv));
  }
});

test('parseTarget accepts explicit loopback origin and custom topic', () => {
  assert.deepEqual(parseTarget(['http://127.0.0.1:49152']), { origin: 'http://127.0.0.1:49152', topicKey: 'studio' });
  assert.deepEqual(parseTarget(['http://127.0.0.1:49152', '--topic', 'scion']), { origin: 'http://127.0.0.1:49152', topicKey: 'scion' });
});

test('custom topic key is used for the works path', async () => {
  const seen = [];
  const results = await runAgainst((req, res) => {
    seen.push(req.url);
    goodHandler()(req, res);
  }, { topicKey: 'studio' });
  assert.equal(results[2].ok, true);
  assert.ok(seen.includes('/api/v1/site/topics/studio/works'));
});

test('runPreflight validates origin and topicKey without the CLI', async () => {
  const bad = [
    { origin: 'http://localhost:8080', topicKey: 'studio' },
    { origin: 'https://127.0.0.1:8080', topicKey: 'studio' },
    { origin: 'http://127.0.0.1:8080/..', topicKey: 'studio' },
    { origin: 'http://127.0.0.1:8080/%2e%2e', topicKey: 'studio' },
    { origin: 'http://127.0.0.1:0', topicKey: 'studio' },
    { origin: 'http://127.0.0.1:65536', topicKey: 'studio' },
    { origin: 'http://127.0.0.1:8080', topicKey: `a${'b'.repeat(63)}` },
  ];
  for (const input of bad) {
    await assert.rejects(runPreflight(input), undefined, JSON.stringify(input));
  }
});

test('validateTarget enforces port range and topic key length', () => {
  assert.deepEqual(validateTarget('http://127.0.0.1:1', 'studio'), { origin: 'http://127.0.0.1:1', topicKey: 'studio' });
  assert.deepEqual(validateTarget('http://127.0.0.1:65535', 'studio'), { origin: 'http://127.0.0.1:65535', topicKey: 'studio' });
  assert.throws(() => validateTarget('http://127.0.0.1:0', 'studio'));
  assert.throws(() => validateTarget('http://127.0.0.1:65536', 'studio'));
  assert.deepEqual(validateTarget('http://127.0.0.1:8080', `a${'b'.repeat(62)}`).topicKey.length, 63);
  assert.throws(() => validateTarget('http://127.0.0.1:8080', `a${'b'.repeat(63)}`));
});

test('parseTarget unknown option error does not echo the raw value', () => {
  assert.throws(
    () => parseTarget(['http://127.0.0.1:8080', '--leak-me']),
    (error) => !error.message.includes('--leak-me'),
  );
  assert.throws(
    () => parseTarget(['http://127.0.0.1:8080', 'extra-positional']),
    (error) => !error.message.includes('extra-positional'),
  );
});

test('cache-control with only a lookalike token fails no-store', async () => {
  const results = await runAgainst(goodHandler({ worksHeaders: { 'cache-control': 'x-no-store-test' } }));
  assert.equal(results[2].ok, false);
  assert.match(results[2].detail, /no-store/);
  const capResults = await runAgainst(goodHandler({ capabilityHeaders: { 'cache-control': 'max-age=0, x-no-store-test' } }));
  assert.equal(capResults[0].ok, false);
});

test('cache-control directives with spacing and case still pass', async () => {
  const results = await runAgainst(goodHandler({ worksHeaders: { 'cache-control': 'PRIVATE, No-Store ' } }));
  assert.equal(results[2].ok, true);
});

test('works 200 with HTML body fails instead of passing as success', async () => {
  const results = await runAgainst((req, res) => {
    if (req.url === '/api/v1/site/topics/studio/works') {
      res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' });
      res.end('<html><body>proxy fallback</body></html>');
    } else {
      goodHandler()(req, res);
    }
  });
  assert.equal(results[2].ok, false);
  assert.match(results[2].detail, /not JSON/);
});

test('works 200 with a JSON object instead of an array fails', async () => {
  const results = await runAgainst((req, res) => {
    if (req.url === '/api/v1/site/topics/studio/works') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end('{"works":[]}');
    } else {
      goodHandler()(req, res);
    }
  });
  assert.equal(results[2].ok, false);
  assert.match(results[2].detail, /JSON array/);
});

test('redirect with a never-ending body is refused via body cancel', async () => {
  const results = await runAgainst((req, res) => {
    if (req.url === '/api/v1/studio/capabilities') {
      res.writeHead(302, { location: 'http://127.0.0.1:1/' });
      res.flushHeaders();
      // 永不结束响应体；旧实现 arrayBuffer() 会卡到超时。
    } else {
      goodHandler()(req, res);
    }
  }, { timeoutMs: 10_000 });
  assert.equal(results[0].ok, false);
  assert.match(results[0].detail, /redirect-refused/);
  assert.equal(results[2].ok, true);
});
