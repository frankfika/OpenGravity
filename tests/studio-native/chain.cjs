'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { PreflightError, validateAll } = require('./preflight.cjs');

const suiteDir = __dirname;
const repoRoot = path.resolve(suiteDir, '..', '..');
const topicKey = 'studio';
const repo = 'user/example/studio-knowledge';
const binding = {
  key: topicKey,
  repository: repo,
  createdAtMs: 144,
  name: '共创话题',
  allowWorks: true,
  allowQuestions: false,
};

let currentStep = 'preflight';

async function verifyCleanIsolatedDatabase(db) {
  const rows = await db.$queryRawUnsafe('SELECT DATABASE() AS db');
  const activeDb = Array.isArray(rows) ? rows[0]?.db : null;
  if (activeDb !== 'topic_test') {
    throw new PreflightError('Active MySQL schema is not topic_test');
  }

  const checks = [
    ['users', () => db.user.count()],
    ['topic_spaces', () => db.topicSpace.count()],
    ['topic_works', () => db.topicWork.count()],
    ['topic_work_versions', () => db.topicWorkVersion.count()],
    ['topic_helps', () => db.topicHelp.count()],
    ['studio_device_sessions', () => db.studioDeviceSession.count()],
  ];
  const nonEmpty = [];
  for (const [table, countFn] of checks) {
    const count = await countFn();
    if (count > 0) nonEmpty.push(`${table}=${count}`);
  }
  if (nonEmpty.length > 0) {
    throw new PreflightError(
      `Refusing to run: isolated topic_test has uncleaned rows (${nonEmpty.join(', ')})`
    );
  }
}

function runPythonChain(studioRoot, payload) {
  return new Promise((resolve, reject) => {
    const child = spawn('python3.12', ['-B', path.join(suiteDir, 'chain.py')], {
      cwd: studioRoot,
      stdio: ['pipe', 'inherit', 'inherit'],
      env: {
        PATH: process.env.PATH ?? '',
        LANG: 'en_US.UTF-8',
        TMPDIR: process.env.TMPDIR ?? '/tmp',
        PYTHONDONTWRITEBYTECODE: '1',
        NO_PROXY: '127.0.0.1,localhost',
        no_proxy: '127.0.0.1,localhost',
      },
    });
    child.stdin.on('error', () => {});
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ code, signal }));
    child.stdin.end(JSON.stringify(payload));
  });
}

async function main() {
  const checked = validateAll(process.env, {
    suiteDir,
    repoRoot,
    requireRuntimeDir: true,
  });

  currentStep = 'load-api-modules';
  const loadApi = createRequire(path.join(repoRoot, 'apps/api/package.json'));
  const { Test } = loadApi('@nestjs/testing');
  const { VersioningType } = loadApi('@nestjs/common');
  const { ConfigService } = loadApi('@nestjs/config');
  const { JwtService } = loadApi('@nestjs/jwt');
  const { PrismaService } = loadApi('./dist/src/modules/prisma/prisma.service');
  const { TopicsService } = loadApi('./dist/src/modules/site/topics.service');
  const { TopicsController } = loadApi('./dist/src/modules/site/topics.controller');
  const { TopicWorksService } = loadApi('./dist/src/modules/site/topic-works.service');
  const { TopicWorksController } = loadApi('./dist/src/modules/site/topic-works.controller');
  const { StudioWorksController } = loadApi('./dist/src/modules/site/studio-works.controller');
  const { JwtStrategy } = loadApi('./dist/src/modules/auth/jwt.strategy');
  const { StudioDevicesController } = loadApi('./dist/src/modules/auth/studio-devices.controller');
  const { StudioDevicesService } = loadApi('./dist/src/modules/auth/studio-devices.service');
  const {
    StudioAccess,
    StudioIntrospection,
    StudioMeGuard,
    StudioWorksGuard,
  } = loadApi('./dist/src/modules/auth/studio-access');
  const { HttpsStudioIntrospectionAdapter } = loadApi(
    './dist/src/modules/auth/studio-introspection.adapter'
  );

  const db = new PrismaService({ datasourceUrl: checked.db.databaseUrl, log: [] });
  const config = new ConfigService({ SCION_TOPICS_JSON: JSON.stringify([binding]) });
  async function runScionStub(args) {
    if (args[0] === 'repo' && args[1] === 'info' && args[2] === repo) {
      return {
        name: repo,
        visibility: 'public',
        created_at_ms: 144,
        deleted_at_ms: null,
        archived: false,
      };
    }
    if (args[0] === '--repo' && args[1] === repo && args[3] === 'ls') {
      return {
        repo,
        truncated: false,
        issues: [
          {
            repo,
            number: 41,
            title: '为什么已经检索到资料，回答还是错的？',
            state: 'open',
          },
        ],
      };
    }
    throw new Error('Unexpected simulated Scion command');
  }
  const topics = new TopicsService(config, { run: runScionStub });
  const works = new TopicWorksService(db, topics);

  const ids = [randomUUID(), randomUUID(), randomUUID()];
  const secret = randomBytes(32).toString('hex');
  const jwt = new JwtService({ secret });

  let app;
  let as;
  let sessionId;
  let seededUsers = false;
  let mayHaveTopicSpace = false;
  let cleanupFailures = 0;

  try {
    currentStep = 'db-preflight';
    await db.$connect();
    await verifyCleanIsolatedDatabase(db);

    currentStep = 'seed-synthetic-users';
    const records = ids.map((id, index) => ({
      id,
      email: `${id}@studio-native.example.invalid`,
      name: '合成',
      passwordHash: 'disabled',
      role: index === 1 ? 'admin' : 'student',
    }));
    seededUsers = true;
    await db.user.createMany({ data: records });

    currentStep = 'oidc-native-login';
    const { start } = await import(pathToFileURL(path.join(suiteDir, 'issuer.mjs')).href);
    as = await start(async (iss, sub, sid, scope) => {
      assert.equal(sub, 'synthetic');
      const hash = createHash('sha256');
      for (const field of [iss, sub, sid]) {
        hash.update(Buffer.byteLength(field) + ':').update(field);
      }
      const data = {
        userId: ids[0],
        bindingHash: hash.digest('hex'),
        deviceName: 'Local test',
        scopes: scope.split(' ').filter((s) => s.startsWith('studio:')),
        expiresAt: new Date(Date.now() + 300000),
      };
      sessionId = (await db.studioDeviceSession.create({ data })).id;
    }, checked.runtimeDir);

    const caPem = fs.readFileSync(path.join(checked.runtimeDir, 'root.pem'), 'utf8');
    const adapter = new HttpsStudioIntrospectionAdapter({
      issuer: as.issuer,
      audience: as.audience,
      clientId: as.clientId,
      introspectionUrl: as.issuer + '/token/introspection',
      basicUsername: as.resource,
      basicPassword: as.secret,
      ca: caPem,
      resolveUserId: async (iss, sub) => (iss === as.issuer && sub === 'synthetic' ? ids[0] : null),
      capabilities: {
        deviceLoginEnabled: true,
        newSubmissionsEnabled: true,
        exactReceiptsEnabled: true,
      },
    });

    const device = await as.login();
    assert(sessionId, 'Expected local studioDeviceSession row to be created');
    assert.equal((await adapter.introspect(device))?.boundUserId, ids[0]);

    const tokens = records.map((r) =>
      jwt.sign({ sub: r.id, role: r.role, email: r.email }, { expiresIn: 180 })
    );
    // Site JWT must never validate through device introspection.
    assert.equal(await adapter.introspect(tokens[0]), null);

    currentStep = 'start-local-nest-https';
    const moduleRef = await Test.createTestingModule({
      controllers: [
        StudioWorksController,
        TopicsController,
        TopicWorksController,
        StudioDevicesController,
      ],
      providers: [
        StudioWorksGuard,
        { provide: StudioIntrospection, useValue: adapter },
        StudioDevicesService,
        StudioMeGuard,
        StudioAccess,
        JwtStrategy,
        { provide: PrismaService, useValue: db },
        { provide: ConfigService, useValue: new ConfigService({ JWT_SECRET: secret }) },
        { provide: TopicsService, useValue: topics },
        { provide: TopicWorksService, useValue: works },
      ],
    }).compile();

    app = moduleRef.createNestApplication({ logger: false, httpsOptions: as.tls });
    app.setGlobalPrefix('api').enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.listen(0, '127.0.0.1');
    const base = 'https://127.0.0.1:' + app.getHttpServer().address().port;

    currentStep = 'python-chain';
    mayHaveTopicSpace = true;
    const { code, signal } = await runPythonChain(checked.studioRoot, {
      base,
      tokens,
      ids,
      repo,
      device,
      sessionId,
      probe: checked.probe.probePath,
      cafile: path.join(checked.runtimeDir, 'root.pem'),
    });
    assert.equal(signal, null);
    assert.equal(code, 0);

    currentStep = 'verify-mysql-state';
    const rows = await db.topicWorkVersion.findMany({ where: { authorId: ids[0] } });
    assert.equal(rows.length, 2);
    assert.equal(rows.find((v) => v.version === 1)?.status, 'returned');
    assert.equal(rows.find((v) => v.version === 2)?.status, 'published');
    assert.notEqual(rows.find((v) => v.version === 2)?.takenDownAt, null);

    const sessionRow = await db.studioDeviceSession.findUnique({
      where: { id: sessionId },
      select: { revokedAt: true },
    });
    assert.notEqual(sessionRow?.revokedAt, null);

    console.log(
      'PASS exactly 2 MySQL versions, unchanged revision history, takedown recorded, and device session revoked'
    );
  } finally {
    if (app) {
      await app.close().catch(() => {
        cleanupFailures += 1;
      });
    }
    if (as) {
      try {
        as.close();
      } catch {
        cleanupFailures += 1;
      }
    }
    if (seededUsers) {
      let createdWorkIds = [];
      try {
        const found = await db.topicWork.findMany({
          where: { authorId: { in: ids } },
          select: { id: true },
        });
        createdWorkIds = found.map((x) => x.id);
      } catch {
        cleanupFailures += 1;
      }

      const cleanupSteps = [
        () => db.notification.deleteMany({ where: { userId: { in: ids } } }),
        () => db.topicHelp.deleteMany({ where: { userId: { in: ids } } }),
        () =>
          createdWorkIds.length > 0
            ? db.auditLog.deleteMany({
                where: {
                  userId: { in: ids },
                  entity: 'topic_work',
                  entityId: { in: createdWorkIds },
                },
              })
            : Promise.resolve(),
        () =>
          db.topicWorkVersion.deleteMany({
            where: { authorId: { in: ids }, sourceWorkId: { not: null } },
          }),
        () => db.topicWorkVersion.deleteMany({ where: { authorId: { in: ids } } }),
        () => db.topicWork.deleteMany({ where: { authorId: { in: ids } } }),
        () =>
          mayHaveTopicSpace
            ? db.topicSpace.deleteMany({ where: { key: topicKey, repository: repo } })
            : Promise.resolve(),
        () => db.studioDeviceSession.deleteMany({ where: { userId: { in: ids } } }),
        () => db.user.deleteMany({ where: { id: { in: ids } } }),
      ];

      for (const stepFn of cleanupSteps) {
        try {
          await stepFn();
        } catch {
          cleanupFailures += 1;
        }
      }

      try {
        const remainingUsers = await db.user.count({ where: { id: { in: ids } } });
        const remainingSpace = mayHaveTopicSpace
          ? await db.topicSpace.count({ where: { key: topicKey, repository: repo } })
          : 0;
        if (remainingUsers > 0 || remainingSpace > 0) {
          cleanupFailures += 1;
        }
      } catch {
        cleanupFailures += 1;
      }
    }
    await db.$disconnect().catch(() => {});
  }

  if (cleanupFailures > 0) {
    console.error(`FAIL cleanup (${cleanupFailures} step(s) failed)`);
    process.exitCode = 1;
  } else {
    console.log('PASS cleanup of synthetic database records');
  }
}

main().catch((err) => {
  if (err instanceof PreflightError) {
    console.error(`FAIL preflight: ${err.safeReason}`);
    process.exitCode = 2;
    return;
  }
  const name = err?.name || 'Error';
  const code = typeof err?.code === 'string' || typeof err?.code === 'number' ? ` code=${err.code}` : '';
  console.error(`FAIL studio-native step=${currentStep} error=${name}${code}`);
  process.exitCode = 1;
});
