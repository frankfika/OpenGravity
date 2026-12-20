'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SYNTHETIC_SIP_QUERY = 'GravityFixture';
const MAX_PROBE_BYTES = 16 * 1024;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

const REQUIRED_API_DIST_FILES = [
  'modules/prisma/prisma.service.js',
  'modules/auth/jwt.strategy.js',
  'modules/auth/studio-access.js',
  'modules/auth/studio-devices.controller.js',
  'modules/auth/studio-devices.service.js',
  'modules/auth/studio-introspection.adapter.js',
  'modules/site/topics.service.js',
  'modules/site/topics.controller.js',
  'modules/site/topic-works.service.js',
  'modules/site/topic-works.controller.js',
  'modules/site/studio-works.controller.js',
];

const REQUIRED_STUDIO_FILES = [
  'contracts/CLT.json',
  'contracts/studio/StudioAuthorization.swift',
  'contracts/studio/StudioLogin.swift',
  'contracts/studio/sip_host.py',
  'packages/core/studio/delivery.py',
  'packages/core/studio/transport.py',
  'packages/data/studio/drafts.py',
];

const FORBIDDEN_SUITE_ARTIFACTS = new Set([
  'root.key',
  'root.pem',
  'root.srl',
  'key.pem',
  'cert.pem',
  'cert.der',
  'leaf.csr',
  'leaf.cnf',
  'login',
]);

class PreflightError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'PreflightError';
    this.safeReason = reason;
  }
}

function isPathInside(candidate, parent) {
  const rel = path.relative(parent, candidate);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function safeRealpath(targetPath) {
  try {
    return fs.realpathSync(targetPath);
  } catch {
    return path.resolve(targetPath);
  }
}

function validateEnvironment(env) {
  if (env.NODE_ENV && env.NODE_ENV !== 'test') {
    throw new PreflightError('Unexpected NODE_ENV (must be unset or "test")');
  }
  for (const key of ['OG_STUDIO_ROOT', 'STUDIO_SIP_PROBE', 'TOPIC_TEST_DATABASE_URL']) {
    if (typeof env[key] !== 'string' || env[key].trim().length === 0) {
      throw new PreflightError(`Missing required environment variable ${key}`);
    }
  }
  if (env.DATABASE_URL && env.DATABASE_URL !== env.TOPIC_TEST_DATABASE_URL) {
    throw new PreflightError('DATABASE_URL is already set and differs from TOPIC_TEST_DATABASE_URL');
  }
}

function validateTestDatabaseUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0) {
    throw new PreflightError('TOPIC_TEST_DATABASE_URL must be explicitly set');
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new PreflightError('TOPIC_TEST_DATABASE_URL is not a valid URL');
  }
  const hasQueryOrFragment =
    parsed.search !== '' ||
    parsed.hash !== '' ||
    rawUrl.includes('?') ||
    rawUrl.includes('#');
  const portNum = Number(parsed.port);
  if (
    parsed.protocol !== 'mysql:' ||
    parsed.hostname !== '127.0.0.1' ||
    parsed.pathname !== '/topic_test' ||
    !/^\d{1,5}$/.test(parsed.port) ||
    !Number.isInteger(portNum) ||
    portNum < 1 ||
    portNum > 65535 ||
    parsed.username === '' ||
    hasQueryOrFragment
  ) {
    throw new PreflightError(
      'TOPIC_TEST_DATABASE_URL must strictly match mysql://<user>:<pass>@127.0.0.1:<port>/topic_test without query or fragment'
    );
  }
  return { databaseUrl: rawUrl, host: '127.0.0.1', port: portNum, database: 'topic_test' };
}

function validateStudioRoot(studioRoot) {
  if (typeof studioRoot !== 'string' || studioRoot.trim().length === 0) {
    throw new PreflightError('OG_STUDIO_ROOT must be set');
  }
  const resolved = path.resolve(studioRoot);
  let st;
  try {
    st = fs.statSync(resolved);
  } catch {
    throw new PreflightError('OG_STUDIO_ROOT does not exist');
  }
  if (!st.isDirectory()) {
    throw new PreflightError('OG_STUDIO_ROOT is not a directory');
  }
  for (const rel of REQUIRED_STUDIO_FILES) {
    if (!fs.existsSync(path.join(resolved, rel))) {
      throw new PreflightError(`OG_STUDIO_ROOT is missing required file ${rel}`);
    }
  }
  const hasTopicsModule =
    fs.existsSync(path.join(resolved, 'contracts/topics.py')) ||
    fs.existsSync(path.join(resolved, 'contracts/topics/__init__.py'));
  if (!hasTopicsModule) {
    throw new PreflightError('OG_STUDIO_ROOT is missing contracts/topics module');
  }
  return resolved;
}

function validateSipProbe(probePath, options = {}) {
  if (typeof probePath !== 'string' || !path.isAbsolute(probePath)) {
    throw new PreflightError('STUDIO_SIP_PROBE must be an explicit absolute file path');
  }
  let st;
  try {
    st = fs.lstatSync(probePath);
  } catch {
    throw new PreflightError('STUDIO_SIP_PROBE file does not exist');
  }
  if (st.isSymbolicLink() || !st.isFile()) {
    throw new PreflightError('STUDIO_SIP_PROBE must be a regular non-symlink file');
  }
  if (typeof process.getuid === 'function' && st.uid !== process.getuid()) {
    throw new PreflightError('STUDIO_SIP_PROBE must be owned by the current user');
  }
  if ((st.mode & 0o077) !== 0) {
    throw new PreflightError('STUDIO_SIP_PROBE must have private permissions (chmod 600 or 400)');
  }
  if (st.size <= 0 || st.size > MAX_PROBE_BYTES) {
    throw new PreflightError('STUDIO_SIP_PROBE file size is out of allowed bounds');
  }

  const probeDirReal = safeRealpath(path.dirname(probePath));
  if (options.repoRoot && isPathInside(probeDirReal, safeRealpath(options.repoRoot))) {
    throw new PreflightError('STUDIO_SIP_PROBE must reside outside the OpenGravity repository');
  }
  if (options.studioRoot && isPathInside(probeDirReal, safeRealpath(options.studioRoot))) {
    throw new PreflightError('STUDIO_SIP_PROBE must reside outside OG_STUDIO_ROOT');
  }

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(probePath, 'utf8'));
  } catch {
    throw new PreflightError('STUDIO_SIP_PROBE must contain valid UTF-8 JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new PreflightError('STUDIO_SIP_PROBE JSON root must be an object');
  }
  if (typeof parsed.endpoint !== 'string' || parsed.endpoint.trim().length === 0) {
    throw new PreflightError('STUDIO_SIP_PROBE must define a non-empty endpoint string');
  }
  if (typeof parsed.token !== 'string' || parsed.token.trim().length === 0) {
    throw new PreflightError('STUDIO_SIP_PROBE must define a non-empty token string');
  }
  if ('query' in parsed && parsed.query !== SYNTHETIC_SIP_QUERY) {
    throw new PreflightError(`STUDIO_SIP_PROBE query override rejected; only "${SYNTHETIC_SIP_QUERY}" is allowed`);
  }

  let endpointUrl;
  try {
    endpointUrl = new URL(parsed.endpoint);
  } catch {
    throw new PreflightError('STUDIO_SIP_PROBE endpoint is not a valid URL');
  }
  if (endpointUrl.protocol !== 'http:' && endpointUrl.protocol !== 'https:') {
    throw new PreflightError('STUDIO_SIP_PROBE endpoint must use http or https');
  }
  if (!LOOPBACK_HOSTS.has(endpointUrl.hostname)) {
    throw new PreflightError('STUDIO_SIP_PROBE endpoint must target a local loopback address');
  }
  if (endpointUrl.username || endpointUrl.password || endpointUrl.hash) {
    throw new PreflightError('STUDIO_SIP_PROBE endpoint must not include credentials or fragment');
  }
  if (endpointUrl.port !== '') {
    const portNum = Number(endpointUrl.port);
    if (!/^\d{1,5}$/.test(endpointUrl.port) || portNum < 1 || portNum > 65535) {
      throw new PreflightError('STUDIO_SIP_PROBE endpoint port is invalid');
    }
  }

  return { probePath, syntheticQuery: SYNTHETIC_SIP_QUERY };
}

function validateSuiteLeftovers(suiteDir) {
  let entries;
  try {
    entries = fs.readdirSync(suiteDir);
  } catch {
    throw new PreflightError('Unable to inspect tests/studio-native directory');
  }
  const leftovers = entries.filter(
    (name) => name.startsWith('.run.') || FORBIDDEN_SUITE_ARTIFACTS.has(name)
  );
  if (leftovers.length > 0) {
    throw new PreflightError(
      `Uncleaned temporary artifacts found in tests/studio-native (${leftovers.length} item(s))`
    );
  }
}

function validateRepoArtifacts(repoRoot, suiteDir) {
  if (!fs.existsSync(path.join(repoRoot, 'apps/api/package.json'))) {
    throw new PreflightError('Missing apps/api/package.json under repository root');
  }
  if (!fs.existsSync(path.join(repoRoot, 'apps/web/package.json'))) {
    throw new PreflightError('Missing apps/web/package.json under repository root');
  }
  for (const rel of REQUIRED_API_DIST_FILES) {
    if (!fs.existsSync(path.join(repoRoot, 'apps/api/dist/src', rel))) {
      throw new PreflightError(
        `Missing compiled API module apps/api/dist/src/${rel} (run pnpm build:api first)`
      );
    }
  }
  if (!fs.existsSync(path.join(suiteDir, 'node_modules/oidc-provider'))) {
    throw new PreflightError(
      'Missing tests/studio-native/node_modules/oidc-provider (install with frozen lockfile first)'
    );
  }
}

function validateRuntimeDir(runtimeDir) {
  if (typeof runtimeDir !== 'string' || !path.isAbsolute(runtimeDir)) {
    throw new PreflightError('STUDIO_NATIVE_RUNTIME_DIR must be set to an absolute directory (invoke via run.sh)');
  }
  let st;
  try {
    st = fs.lstatSync(runtimeDir);
  } catch {
    throw new PreflightError('STUDIO_NATIVE_RUNTIME_DIR does not exist');
  }
  if (st.isSymbolicLink() || !st.isDirectory()) {
    throw new PreflightError('STUDIO_NATIVE_RUNTIME_DIR must be a regular directory');
  }
  if (typeof process.getuid === 'function' && st.uid !== process.getuid()) {
    throw new PreflightError('STUDIO_NATIVE_RUNTIME_DIR must be owned by the current user');
  }
  if ((st.mode & 0o077) !== 0) {
    throw new PreflightError('STUDIO_NATIVE_RUNTIME_DIR must have private 0700 permissions');
  }
  if (fs.existsSync(path.join(runtimeDir, 'root.key'))) {
    throw new PreflightError('Ephemeral CA private key root.key must be removed after signing');
  }
  for (const name of ['root.pem', 'cert.pem', 'key.pem', 'cert.der', 'login']) {
    const full = path.join(runtimeDir, name);
    let fst;
    try {
      fst = fs.lstatSync(full);
    } catch {
      throw new PreflightError(`Missing runtime artifact ${name}`);
    }
    if (fst.isSymbolicLink() || !fst.isFile()) {
      throw new PreflightError(`Runtime artifact ${name} must be a regular non-symlink file`);
    }
    if (name === 'key.pem' && (fst.mode & 0o077) !== 0) {
      throw new PreflightError('Runtime TLS private key key.pem must have private permissions');
    }
  }
  return runtimeDir;
}

function validateAll(env, options = {}) {
  const suiteDir = options.suiteDir || __dirname;
  const repoRoot = options.repoRoot || path.resolve(suiteDir, '..', '..');
  validateEnvironment(env);
  const db = validateTestDatabaseUrl(env.TOPIC_TEST_DATABASE_URL);
  validateSuiteLeftovers(suiteDir);
  const studioRoot = validateStudioRoot(env.OG_STUDIO_ROOT);
  const probe = validateSipProbe(env.STUDIO_SIP_PROBE, { repoRoot, studioRoot });
  if (options.checkRepoArtifacts !== false) {
    validateRepoArtifacts(repoRoot, suiteDir);
  }
  const runtimeDir = options.requireRuntimeDir
    ? validateRuntimeDir(env.STUDIO_NATIVE_RUNTIME_DIR)
    : null;
  return { repoRoot, suiteDir, studioRoot, db, probe, runtimeDir };
}

module.exports = {
  SYNTHETIC_SIP_QUERY,
  PreflightError,
  validateEnvironment,
  validateTestDatabaseUrl,
  validateStudioRoot,
  validateSipProbe,
  validateSuiteLeftovers,
  validateRepoArtifacts,
  validateRuntimeDir,
  validateAll,
};

if (require.main === module) {
  try {
    validateAll(process.env, { requireRuntimeDir: false });
    process.stdout.write('PASS preflight checks\n');
  } catch (err) {
    const reason = err instanceof PreflightError ? err.safeReason : err?.name || 'Error';
    process.stderr.write(`FAIL preflight: ${reason}\n`);
    process.exit(2);
  }
}
