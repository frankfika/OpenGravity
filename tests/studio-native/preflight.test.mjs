import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const suiteDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(suiteDir, '..', '..');
const require = createRequire(import.meta.url);
const {
  PreflightError,
  validateEnvironment,
  validateRuntimeDir,
  validateSipProbe,
  validateSuiteLeftovers,
  validateTestDatabaseUrl,
} = require('./preflight.cjs');

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'og-studio-native-test-'));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function writePrivateProbe(dir, name, content, mode = 0o600) {
  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, typeof content === 'string' ? content : JSON.stringify(content), {
    mode,
  });
  fs.chmodSync(filePath, mode);
  return filePath;
}

test('validateTestDatabaseUrl accepts only strict 127.0.0.1 topic_test MySQL URLs', () => {
  const secretPass = 'SUPER_SECRET_DB_PASS_98765';
  const valid = `mysql://tester:${secretPass}@127.0.0.1:3306/topic_test`;
  const res = validateTestDatabaseUrl(valid);
  assert.deepEqual(res, {
    databaseUrl: valid,
    host: '127.0.0.1',
    port: 3306,
    database: 'topic_test',
  });

  const invalidCases = [
    `mysql://tester:${secretPass}@localhost:3306/topic_test`,
    `mysql://tester:${secretPass}@127.0.0.2:3306/topic_test`,
    `mysql://tester:${secretPass}@10.0.0.5:3306/topic_test`,
    `mysql://tester:${secretPass}@127.0.0.1:3306/secondplanet`,
    `mysql://tester:${secretPass}@127.0.0.1:3306/topic_test_extra`,
    `postgres://tester:${secretPass}@127.0.0.1:3306/topic_test`,
    `mysql://tester:${secretPass}@127.0.0.1/topic_test`,
    `mysql://tester:${secretPass}@127.0.0.1:0/topic_test`,
    `mysql://@127.0.0.1:3306/topic_test`,
    `mysql://tester:${secretPass}@127.0.0.1:3306/topic_test?socket=/tmp/mysql.sock`,
    `mysql://tester:${secretPass}@127.0.0.1:3306/topic_test?`,
    `mysql://tester:${secretPass}@127.0.0.1:3306/topic_test#frag`,
    `not-a-url-${secretPass}`,
  ];

  for (const url of invalidCases) {
    assert.throws(
      () => validateTestDatabaseUrl(url),
      (err) => {
        assert(err instanceof PreflightError);
        assert(!err.safeReason.includes(secretPass), 'Error must never leak DB password');
        assert(!err.message.includes(secretPass), 'Error message must never leak DB password');
        return true;
      }
    );
  }
});

test('validateEnvironment rejects unexpected NODE_ENV and mismatched DATABASE_URL', () => {
  const baseEnv = {
    OG_STUDIO_ROOT: '/tmp/studio',
    STUDIO_SIP_PROBE: '/tmp/probe.json',
    TOPIC_TEST_DATABASE_URL: 'mysql://u:p@127.0.0.1:3306/topic_test',
  };

  validateEnvironment(baseEnv);
  validateEnvironment({ ...baseEnv, NODE_ENV: 'test', DATABASE_URL: baseEnv.TOPIC_TEST_DATABASE_URL });

  assert.throws(() => validateEnvironment({ ...baseEnv, NODE_ENV: 'production' }), PreflightError);
  assert.throws(() => validateEnvironment({ ...baseEnv, NODE_ENV: 'development' }), PreflightError);
  assert.throws(
    () =>
      validateEnvironment({
        ...baseEnv,
        DATABASE_URL: 'mysql://u:p@127.0.0.1:3306/prod_db',
      }),
    PreflightError
  );
  assert.throws(() => validateEnvironment({ ...baseEnv, STUDIO_SIP_PROBE: '' }), PreflightError);
});

test('validateSipProbe enforces private local loopback probe and GravityFixture query without leaking token', () => {
  const secretToken = 'SIP_SECRET_TOKEN_XYZ_12345';
  withTempDir((dir) => {
    const fakeStudio = path.join(dir, 'studio');
    fs.mkdirSync(fakeStudio);

    const goodProbe = writePrivateProbe(dir, 'good.json', {
      endpoint: 'http://127.0.0.1:4199/mcp',
      token: secretToken,
    });
    const ok = validateSipProbe(goodProbe, { repoRoot, studioRoot: fakeStudio });
    assert.equal(ok.syntheticQuery, 'GravityFixture');

    // Mode 0644 (non-private) must be rejected.
    const publicProbe = writePrivateProbe(
      dir,
      'public.json',
      { endpoint: 'http://127.0.0.1:4199/mcp', token: secretToken },
      0o644
    );
    assert.throws(
      () => validateSipProbe(publicProbe, { repoRoot, studioRoot: fakeStudio }),
      PreflightError
    );

    // Symlink must be rejected.
    const symlinkProbe = path.join(dir, 'link.json');
    fs.symlinkSync(goodProbe, symlinkProbe);
    assert.throws(
      () => validateSipProbe(symlinkProbe, { repoRoot, studioRoot: fakeStudio }),
      PreflightError
    );

    // Relative path must be rejected.
    assert.throws(
      () => validateSipProbe('relative/probe.json', { repoRoot, studioRoot: fakeStudio }),
      PreflightError
    );

    // Inside OG_STUDIO_ROOT must be rejected.
    const insideStudio = writePrivateProbe(fakeStudio, 'inside.json', {
      endpoint: 'http://127.0.0.1:4199/mcp',
      token: secretToken,
    });
    assert.throws(
      () => validateSipProbe(insideStudio, { repoRoot, studioRoot: fakeStudio }),
      PreflightError
    );

    // Remote Sip endpoint must be rejected and never leak token or endpoint.
    const remoteProbe = writePrivateProbe(dir, 'remote.json', {
      endpoint: 'https://sip.example.com/mcp',
      token: secretToken,
    });
    assert.throws(
      () => validateSipProbe(remoteProbe, { repoRoot, studioRoot: fakeStudio }),
      (err) => {
        assert(err instanceof PreflightError);
        assert(!err.safeReason.includes(secretToken));
        assert(!err.safeReason.includes('sip.example.com'));
        return true;
      }
    );

    // Non-synthetic query override must be rejected.
    const badQueryProbe = writePrivateProbe(dir, 'bad-query.json', {
      endpoint: 'http://127.0.0.1:4199/mcp',
      token: secretToken,
      query: 'RealPersonalNotes',
    });
    assert.throws(
      () => validateSipProbe(badQueryProbe, { repoRoot, studioRoot: fakeStudio }),
      PreflightError
    );

    // Endpoint with credentials or port 0 must be rejected.
    const badEndpointProbe = writePrivateProbe(dir, 'bad-ep.json', {
      endpoint: 'http://user:pass@127.0.0.1:4199/mcp',
      token: secretToken,
    });
    assert.throws(
      () => validateSipProbe(badEndpointProbe, { repoRoot, studioRoot: fakeStudio }),
      PreflightError
    );
  });
});

test('validateSuiteLeftovers rejects .run.* directories and stray key/binary artifacts', () => {
  withTempDir((dir) => {
    validateSuiteLeftovers(dir);
    fs.mkdirSync(path.join(dir, '.run.12345678'));
    assert.throws(() => validateSuiteLeftovers(dir), PreflightError);
    fs.rmSync(path.join(dir, '.run.12345678'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'key.pem'), 'dummy');
    assert.throws(() => validateSuiteLeftovers(dir), PreflightError);
  });
});

test('validateRuntimeDir enforces 0700 dir, private key.pem, and removed root.key', () => {
  withTempDir((dir) => {
    const rt = path.join(dir, 'rt');
    fs.mkdirSync(rt, { mode: 0o700 });
    fs.chmodSync(rt, 0o700);
    for (const name of ['root.pem', 'cert.pem', 'key.pem', 'cert.der', 'login']) {
      const f = path.join(rt, name);
      fs.writeFileSync(f, 'placeholder', { mode: 0o600 });
      fs.chmodSync(f, 0o600);
    }
    assert.equal(validateRuntimeDir(rt), rt);

    // Leftover CA private key must be rejected.
    fs.writeFileSync(path.join(rt, 'root.key'), 'ca-key', { mode: 0o600 });
    assert.throws(() => validateRuntimeDir(rt), PreflightError);
    fs.rmSync(path.join(rt, 'root.key'));

    // Loose key.pem permissions must be rejected.
    fs.chmodSync(path.join(rt, 'key.pem'), 0o644);
    assert.throws(() => validateRuntimeDir(rt), PreflightError);
  });
});

test('chain.py load_isolated_probe independently enforces private loopback probe rules', () => {
  withTempDir((dir) => {
    const good = writePrivateProbe(dir, 'good.json', {
      endpoint: 'http://127.0.0.1:4199/mcp',
      token: 'local-synthetic-token',
    });
    const remote = writePrivateProbe(dir, 'remote.json', {
      endpoint: 'https://sip.example.com/mcp',
      token: 'local-synthetic-token',
    });
    const loose = writePrivateProbe(
      dir,
      'loose.json',
      { endpoint: 'http://127.0.0.1:4199/mcp', token: 'local-synthetic-token' },
      0o644
    );
    const pyCheck = `
import importlib.util, sys
spec = importlib.util.spec_from_file_location("chain_mod", sys.argv[1])
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
ok = mod.load_isolated_probe(sys.argv[2])
assert ok["endpoint"] == "http://127.0.0.1:4199/mcp"
for bad in (sys.argv[3], sys.argv[4]):
    try:
        mod.load_isolated_probe(bad)
    except mod.CheckError:
        pass
    else:
        raise SystemExit("expected rejection")
print("OK")
`;
    const out = execFileSync(
      'python3.12',
      ['-B', '-c', pyCheck, path.join(suiteDir, 'chain.py'), good, remote, loose],
      { encoding: 'utf8' }
    );
    assert.equal(out.trim(), 'OK');
  });
});

test('run.sh supports --help and fails fast from an arbitrary cwd without creating leftovers', () => {
  const helpOut = execFileSync('bash', [path.join(suiteDir, 'run.sh'), '--help'], {
    cwd: os.tmpdir(),
    encoding: 'utf8',
  });
  assert(helpOut.includes('TOPIC_TEST_DATABASE_URL'));
  assert(helpOut.includes('STUDIO_SIP_PROBE'));

  let exitStatus = 0;
  let stderr = '';
  try {
    execFileSync('bash', [path.join(suiteDir, 'run.sh')], {
      cwd: os.tmpdir(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        PATH: process.env.PATH,
        OG_STUDIO_ROOT: '/nonexistent/studio',
        STUDIO_SIP_PROBE: '/nonexistent/probe.json',
        TOPIC_TEST_DATABASE_URL: 'mysql://u:SECRET_PASS_777@example.com:3306/prod',
      },
    });
  } catch (err) {
    exitStatus = err.status;
    stderr = String(err.stderr || '');
  }
  assert.equal(exitStatus, 2);
  assert(stderr.includes('FAIL preflight:'));
  assert(!stderr.includes('SECRET_PASS_777'), 'run.sh must not leak DB password on preflight failure');
  validateSuiteLeftovers(suiteDir);
});
