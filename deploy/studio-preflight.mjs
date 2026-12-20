#!/usr/bin/env node
// M6 T31 离线预检：核验 Studio/话题交付链路的协议、设备开关、匿名拒绝与缓存头。
// 只接受显式 127.0.0.1 + 端口的本地隔离 HTTP 服务；不跟随重定向、不接受凭据、
// 不输出响应体。仅使用 Node 标准库（全局 fetch），无安装、无公网访问。
//
// 用法：node deploy/studio-preflight.mjs http://127.0.0.1:<port> [--topic <key>]
import { pathToFileURL } from 'node:url';

export const MAX_BODY_BYTES = 64 * 1024;
export const DEFAULT_TIMEOUT_MS = 5_000;

const EXPECTED_CAPABILITIES = {
  protocolVersion: 1,
  deviceLoginEnabled: false,
  exactReceiptsEnabled: false,
  newSubmissionsEnabled: false,
};

// 只接受完整原始 origin 串：协议、字面 127.0.0.1、显式端口、无路径/查询/凭据。
// 直接匹配原始输入而非 URL 归一化结果，拒绝 127.1、十进制别名和 /.. 归一化绕过。
const ORIGIN_PATTERN = /^http:\/\/127\.0\.0\.1:(\d{1,5})\/?$/;
// 与 packages/shared-types/src/topics.ts 的 topicKey 一致：最长 63 字符。
const TOPIC_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}$/;

export function validateTarget(originValue, topicKey) {
  const match = ORIGIN_PATTERN.exec(originValue ?? '');
  if (!match) throw new Error('target must be the literal origin http://127.0.0.1:<port>');
  const port = Number(match[1]);
  if (port < 1 || port > 65535) throw new Error('target port must be between 1 and 65535');
  if (!TOPIC_KEY_PATTERN.test(topicKey)) throw new Error('invalid topic key');
  return { origin: `http://127.0.0.1:${port}`, topicKey };
}

export function parseTarget(argv) {
  let originArg;
  let topicKey = 'studio';
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--topic') {
      i += 1;
      topicKey = argv[i] ?? '';
    } else if (arg.startsWith('--topic=')) {
      topicKey = arg.slice('--topic='.length);
    } else if (arg.startsWith('--')) {
      throw new Error('unknown option');
    } else if (originArg === undefined) {
      originArg = arg;
    } else {
      throw new Error('unexpected extra argument');
    }
  }
  if (!originArg) {
    throw new Error('usage: node deploy/studio-preflight.mjs http://127.0.0.1:<port> [--topic <key>]');
  }
  return validateTarget(originArg, topicKey);
}

async function readCapped(response) {
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) throw new Error('response-too-large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function fetchChecked(url, timeoutMs) {
  const response = await fetch(url, {
    method: 'GET',
    redirect: 'manual',
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (response.status >= 300 && response.status < 400) {
    // 取消流即可，不必读取重定向响应体（可能无界）。
    await response.body?.cancel().catch(() => undefined);
    const error = new Error('redirect-refused');
    error.status = response.status;
    throw error;
  }
  const body = await readCapped(response);
  return { status: response.status, cacheControl: response.headers.get('cache-control') ?? '', body };
}

function check(name, run) {
  return run().then(
    (detail) => ({ name, ok: true, detail }),
    (error) => ({ name, ok: false, detail: error.message }),
  );
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

// 按逗号拆分后精确匹配指令 token，避免 x-no-store-test 之类的子串误判。
function hasNoStore(cacheControl) {
  return cacheControl.split(',').some((token) => token.trim().toLowerCase() === 'no-store');
}

export async function runPreflight({ origin, topicKey, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  // 直接调用也必须过同一份 origin/topicKey 校验，不能绕过 CLI 入口。
  const target = validateTarget(origin, topicKey);
  const capabilities = await check('capabilities', async () => {
    const res = await fetchChecked(`${target.origin}/api/v1/studio/capabilities`, timeoutMs);
    expect(res.status === 200, `expected HTTP 200, got ${res.status}`);
    expect(hasNoStore(res.cacheControl), 'missing Cache-Control: no-store');
    let body;
    try {
      body = JSON.parse(res.body);
    } catch {
      throw new Error('capabilities response is not JSON');
    }
    expect(body && typeof body === 'object' && !Array.isArray(body), 'capabilities response is not an object');
    expect(
      body.protocolVersion === EXPECTED_CAPABILITIES.protocolVersion,
      `protocolVersion must be ${EXPECTED_CAPABILITIES.protocolVersion}`,
    );
    for (const flag of ['deviceLoginEnabled', 'exactReceiptsEnabled', 'newSubmissionsEnabled']) {
      expect(body[flag] === false, `${flag} must be false (device path stays closed)`);
    }
    return 'protocolVersion=1, device login/receipts/submissions all off, no-store';
  });

  const devices = await check('studio-devices-anonymous', async () => {
    const res = await fetchChecked(`${target.origin}/api/v1/auth/studio-devices`, timeoutMs);
    expect(res.status === 401 || res.status === 403, `anonymous access must be rejected, got HTTP ${res.status}`);
    return `anonymous rejected with HTTP ${res.status}`;
  });

  const works = await check('public-works-cache', async () => {
    const res = await fetchChecked(`${target.origin}/api/v1/site/topics/${target.topicKey}/works`, timeoutMs);
    expect(res.status === 200, `expected HTTP 200, got ${res.status}`);
    expect(hasNoStore(res.cacheControl), 'missing Cache-Control: no-store');
    let body;
    try {
      body = JSON.parse(res.body);
    } catch {
      throw new Error('works response is not JSON');
    }
    expect(Array.isArray(body), 'works response must be a JSON array');
    return `topic "${target.topicKey}" public works 200, JSON array, no-store`;
  });

  return [capabilities, devices, works];
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  try {
    const { origin, topicKey } = parseTarget(process.argv.slice(2));
    const results = await runPreflight({ origin, topicKey });
    for (const result of results) {
      console.log(`${result.ok ? 'PASS' : 'FAIL'} ${result.name} ${result.detail}`);
    }
    const failed = results.filter((result) => !result.ok).length;
    console.log(`preflight: ${results.length - failed}/${results.length} passed (local loopback only, not a production check)`);
    process.exitCode = failed === 0 ? 0 : 1;
  } catch (error) {
    console.error(`preflight aborted: ${error.message}`);
    process.exitCode = 2;
  }
}
