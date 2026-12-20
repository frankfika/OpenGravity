#!/usr/bin/env node
// S33 · M6 T33 独立本地跨版本复验。仅本地合成环境：不联网、不读凭据、不安装依赖、不自动放行。
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const USAGE = `用法: node tests/studio-release-local.mjs [--help]

环境变量（路径必须指向本地可信目录）:
  OG_STUDIO_ROOT     Studio 检出根目录（必需）
  OG_STUDIO_APP      本地 .app 路径（必需；用于 plist 指纹与 --app）
  OG_API_ROOT        OpenGravity 根目录（默认本脚本所在仓库）
  OG_STEP_TIMEOUT_MS 单步超时毫秒（默认 300000；正整数，上限 300000）

边界: 仅本地合成数据；不覆盖 App Store、公证、真实网关与试点；输出不构成放行。`;

const BOUNDARY = '本地合成环境；未验证 App Store、公证、真实网关、试点、真实 Sip、原生授权服务器、真实计费与全新设备安装；不构成放行';
const UNVERIFIED = ['App Store 上架', '公证/notarization', '真实网关', '试点环境', '真实 Sip', '原生授权服务器', '真实计费', '全新设备安装'];
const API_FILES = [
  'package.json',
  'scripts/ai-course/evaluate-topic-evidence.test.mjs',
  'apps/api/src/modules/auth/studio-access.ts',
  'apps/api/src/modules/site/topic-works.service.ts',
  'apps/web/src/features/topics/WorkTakedown.tsx',
  'scripts/ai-course/evaluate-topic-evidence.mjs',
  'tests/studio-private-course.mjs',
];
const STUDIO_FILES = [
  'tools/studio_release_check.py',
  'tests/integration/studio/test_sip_comparison.py',
  'tests/core/test_work_delivery.py',
  'tests/data/test_drafts.py',
  'contracts/studio/StudioAuthorization.swift',
  'contracts/studio/assets/today.js',
  'packages/core/studio/delivery.py',
  'packages/data/studio/drafts.py',
];
const MAX_STEP_TIMEOUT_MS = 300000;

const sha = (p) => (existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : null);
const plistKey = (text, key) => (text.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`)) || [])[1] ?? null;
const emit = (report, code) => { process.stdout.write(`${JSON.stringify(report)}\n`); process.exit(code); };

function run(name, cwd, cmd, args, env, timeout) {
  const started = Date.now();
  const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8', timeout, killSignal: 'SIGKILL' });
  const timedOut = r.error?.code === 'ETIMEDOUT' || r.signal === 'SIGKILL';
  return {
    name,
    cwd,
    command: [cmd, ...args].join(' '),
    status: !timedOut && r.status === 0 ? 'pass' : 'fail',
    exitCode: r.status ?? null,
    signal: r.signal ?? null,
    timedOut,
    errorCode: r.error?.code ?? null,
    durationMs: Date.now() - started,
    output: 'withheld', // 工具 stdout/stderr 不透传
    boundary: BOUNDARY,
  };
}

function main() {
  if (process.argv.includes('--help')) { process.stdout.write(`${USAGE}\n`); process.exit(0); }

  const apiRoot = resolve(process.env.OG_API_ROOT || dirname(dirname(fileURLToPath(import.meta.url))));
  const studioRoot = process.env.OG_STUDIO_ROOT ? resolve(process.env.OG_STUDIO_ROOT) : '';
  const appPath = process.env.OG_STUDIO_APP ? resolve(process.env.OG_STUDIO_APP) : '';
  const timeout = Number(process.env.OG_STEP_TIMEOUT_MS || 300000);

  const problems = [];
  if (!studioRoot) problems.push('缺少 OG_STUDIO_ROOT');
  else if (!existsSync(studioRoot) || !statSync(studioRoot).isDirectory()) problems.push(`OG_STUDIO_ROOT 不存在或不是目录: ${studioRoot}`);
  if (!appPath) problems.push('缺少 OG_STUDIO_APP');
  else if (!existsSync(appPath)) problems.push(`OG_STUDIO_APP 不存在: ${appPath}`);
  if (!existsSync(apiRoot) || !statSync(apiRoot).isDirectory()) problems.push(`API 根目录不存在: ${apiRoot}`);
  if (!Number.isInteger(timeout) || timeout <= 0) problems.push('OG_STEP_TIMEOUT_MS 必须为正整数');
  else if (timeout > MAX_STEP_TIMEOUT_MS) problems.push(`OG_STEP_TIMEOUT_MS 不得超过 ${MAX_STEP_TIMEOUT_MS}`);
  if (problems.length) emit({ task: 'S33', overall: 'fail', problems, boundary: BOUNDARY }, 2);

  const plistPath = [join(appPath, 'Contents', 'Info.plist'), appPath].find((p) => p.endsWith('.plist') && existsSync(p)) ?? null;
  const plistText = plistPath ? readFileSync(plistPath, 'utf8') : '';
  const apiVersion = (() => { try { return JSON.parse(readFileSync(join(apiRoot, 'package.json'), 'utf8')).version ?? null; } catch { return null; } })();
  const fingerprints = {
    api: Object.fromEntries(API_FILES.map((f) => [f, sha(join(apiRoot, f))])),
    studio: Object.fromEntries(STUDIO_FILES.map((f) => [f, sha(join(studioRoot, f))])),
    studioPlist: plistPath ? { path: plistPath, sha256: sha(plistPath) } : null,
  };
  const environment = {
    synthetic: true,
    api: { root: apiRoot, version: apiVersion },
    studio: { root: studioRoot, app: appPath, version: plistKey(plistText, 'CFBundleShortVersionString'), build: plistKey(plistText, 'CFBundleVersion') },
    fingerprints,
    boundary: BOUNDARY,
  };

  const missing = [
    ...Object.entries(fingerprints.api).filter(([, v]) => !v).map(([k]) => `api:${k}`),
    ...Object.entries(fingerprints.studio).filter(([, v]) => !v).map(([k]) => `studio:${k}`),
    ...(environment.api.version ? [] : ['api:package.json version']),
    ...(environment.studio.version ? [] : ['studio:plist CFBundleShortVersionString']),
    ...(environment.studio.build ? [] : ['studio:plist CFBundleVersion']),
  ];

  const childEnv = {
    PATH: process.env.PATH ?? '',
    LANG: process.env.LANG ?? 'C.UTF-8',
    TMPDIR: process.env.TMPDIR ?? '/tmp',
    OG_STUDIO_ROOT: studioRoot,
    OG_STUDIO_APP: appPath,
  };
  const steps = [
    run('studio-unittest', studioRoot, 'python3.12', ['-B', '-m', 'unittest', 'tests.integration.studio.test_sip_comparison', 'tests.integration.studio.test_submission_recovery', 'tests.core.test_work_delivery', 'tests.data.test_drafts'], childEnv, timeout),
    run('studio-release-check', studioRoot, 'python3.12', ['-B', 'tools/studio_release_check.py', '--app', appPath, '--profile', 'full'], childEnv, timeout),
    run('api-topic-evidence', apiRoot, process.execPath, ['--test', 'scripts/ai-course/evaluate-topic-evidence.test.mjs'], childEnv, timeout),
  ];

  const overall = steps.every((s) => s.status === 'pass') && missing.length === 0 ? 'pass' : 'fail';
  emit({
    task: 'S33',
    overall,
    environment,
    steps,
    missingFingerprints: missing,
    unverified: UNVERIFIED,
    releaseDecision: 'not-a-release-approval',
    humanSignoffRequired: true,
  }, overall === 'pass' ? 0 : 1);
}

main();
