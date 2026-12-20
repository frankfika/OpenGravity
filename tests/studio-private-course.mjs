#!/usr/bin/env node
// S30 · 真实隔离 MySQL 本地服务集成验证（独立验收，不改产品）
//
// 边界：
//  - 只接受显式 TOPIC_TEST_DATABASE_URL=mysql://<user>:<pass>@127.0.0.1:<port>/topic_test。
//    不加载任何 env 文件，不接受其它主机 / 库名 / 缺端口 / 端口 0 / 任何 query 与 fragment。
//  - 只通过 createRequire(apps/api/package.json) 读已编译的 apps/api/dist/src，
//    不启动整个应用、不编译、不联网、不触碰 Redis / 模型 / Scion / 调度器。
//  - 真实：PrismaService、LearningProjectsService、ProjectAccessPolicyService、
//    EnrollmentGrantsService、TopicWorksService、TopicsService。
//    mock：job queue（无 Redis）、budget（无预算表写）、内容策略（无模型）。
//  - 仅使用 UUID 合成数据；finally 只清理本次创建的对象。
//  - 失败以非 0 退出，且不输出原始异常文本或连接信息。
import { randomUUID } from 'node:crypto';
import { access, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function abort(reason) {
  // 只输出本脚本自己生成的说明，不回显环境变量值或异常原文。
  console.error(`[S30] 前置条件不满足：${reason}`);
  process.exit(2);
}

// ---------- 1. 隔离库边界 ----------
const rawUrl = process.env.TOPIC_TEST_DATABASE_URL;
if (!rawUrl) abort('需要显式设置 TOPIC_TEST_DATABASE_URL（mysql://…@127.0.0.1:<port>/topic_test）');
let parsed;
try {
  parsed = new URL(rawUrl);
} catch {
  abort('TOPIC_TEST_DATABASE_URL 不是合法 URL');
}
// 精确匹配：拒绝任何 query / fragment（含空的 ? 与 #），以及特殊端口 0，
// 避免 host=、socket= 等额外参数或退化端口改变实际连接行为。
const hasQueryOrFragment =
  parsed.search !== '' ||
  parsed.hash !== '' ||
  rawUrl.includes('?') ||
  rawUrl.includes('#');
if (
  parsed.protocol !== 'mysql:' ||
  parsed.hostname !== '127.0.0.1' ||
  parsed.pathname !== '/topic_test' ||
  !/^\d{1,5}$/.test(parsed.port) ||
  Number(parsed.port) === 0 ||
  parsed.username === '' ||
  hasQueryOrFragment
) {
  abort('只接受 mysql://<user>:<pass>@127.0.0.1:<port>/topic_test 形式的本机隔离库');
}

// ---------- 2. 已编译产物 ----------
const apiRequire = createRequire(resolve(rootDir, 'apps/api/package.json'));
const dist = (relative) => resolve(rootDir, 'apps/api/dist/src', relative);
const modules = {
  prisma: 'modules/prisma/prisma.service.js',
  access: 'common/project-access/project-access-policy.service.js',
  grants: 'common/enrollment-grants/enrollment-grants.service.js',
  projects: 'modules/learning-projects/learning-projects.service.js',
  topics: 'modules/site/topics.service.js',
  works: 'modules/site/topic-works.service.js',
};
for (const relative of Object.values(modules)) {
  await access(dist(relative)).catch(() => abort(`缺少已编译产物 apps/api/dist/src/${relative}（先在完整仓库执行 pnpm build:api）`));
}
const apiVersion = JSON.parse(await readFile(resolve(rootDir, 'apps/api/package.json'), 'utf8')).version;
const { PrismaService } = apiRequire(`./dist/src/${modules.prisma}`);
const { ProjectAccessPolicyService } = apiRequire(`./dist/src/${modules.access}`);
const { EnrollmentGrantsService } = apiRequire(`./dist/src/${modules.grants}`);
const { LearningProjectsService } = apiRequire(`./dist/src/${modules.projects}`);
const { TopicsService } = apiRequire(`./dist/src/${modules.topics}`);
const { TopicWorksService } = apiRequire(`./dist/src/${modules.works}`);

// ---------- 3. 断言与报告 ----------
const scenarios = [];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const note = (id, name, expected, actual, pass) => scenarios.push({ id, name, expected, actual, pass });
const check = (id, name, expected, actual) => note(id, name, expected, actual, same(expected, actual));
const rejects = async (id, name, expectedName, run) => {
  try {
    await run();
    note(id, name, expectedName, 'resolved', false);
  } catch (error) {
    const actual = error?.constructor?.name ?? typeof error;
    note(id, name, expectedName, actual, actual === expectedName);
  }
};

// ---------- 4. 装配（mock 边界）----------
const prisma = new PrismaService({ datasourceUrl: rawUrl, log: [] });
const jobQueueCalls = [];
const jobQueue = {
  remove: async (jobId) => { jobQueueCalls.push(jobId); }, // 无 Redis：只记录，不出网
};
const budgetCalls = [];
const budget = {
  reserveInTransaction: async (_tx, input) => { budgetCalls.push(input.feature); return { allowed: true }; },
};
const contentSafetyCalls = [];
const contentSafety = {
  assertAllowed: async (text) => { contentSafetyCalls.push(text.length); }, // 无模型：只计数
};
const config = { get: () => undefined };
const projects = new LearningProjectsService(
  prisma,
  new ProjectAccessPolicyService(),
  jobQueue,
  budget,
  config,
  contentSafety,
  new EnrollmentGrantsService(prisma),
);

// 话题绑定为模拟：TopicsService 只读本地配置 + 假 Scion 客户端，不产生任何外网调用。
const topicKey = `s30-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
const bindings = [{
  key: topicKey,
  name: topicKey,
  repository: `user/example/${topicKey}`,
  createdAtMs: 144,
  allowWorks: true,
}];
const scionCalls = [];
const scion = {
  run: async (args) => {
    scionCalls.push(args.join(' '));
    if (args[0] === 'repo') {
      return { name: args[2], visibility: 'public', created_at_ms: 144, deleted_at_ms: null, archived: false };
    }
    throw new Error('unexpected simulated scion call');
  },
};
const topics = new TopicsService(
  { get: (key) => (key === 'SCION_TOPICS_JSON' ? JSON.stringify(bindings) : undefined) },
  scion,
);
const works = new TopicWorksService(prisma, topics);

// ---------- 5. 合成数据 ----------
const [owner, other, admin] = [randomUUID(), randomUUID(), randomUUID()];
const userIds = [owner, other, admin];
const createdCourseIds = [];
const createdWorkIds = [];
const ownerPrincipal = { userId: owner, role: 'student' };
const otherPrincipal = { userId: other, role: 'student' };
const adminPrincipal = { userId: admin, role: 'admin' };

async function seedUsers() {
  await prisma.user.createMany({
    data: userIds.map((id) => ({
      id,
      name: 'S30 合成用户',
      email: `${id}@example.invalid`,
      passwordHash: 'disabled',
      role: id === admin ? 'admin' : 'student',
    })),
  });
}

async function seedExistingProject() {
  const course = await prisma.course.create({
    data: {
      title: 'S30 已有课程项目', description: '合成', learningPoints: '合成', instructor: '合成',
      level: 'Beginner', duration: '30 分钟', thumbnail: '', tags: '合成', costType: 'free',
      status: 'draft', courseType: 'own', origin: 'ai_personal', visibility: 'private', ownerUserId: owner,
    },
    select: { id: true },
  });
  createdCourseIds.push(course.id);
  const chapter = await prisma.chapter.create({
    data: { courseId: course.id, title: '合成章节', orderIndex: 0 },
    select: { id: true },
  });
  const lessons = [];
  for (const orderIndex of [0, 1]) {
    const lesson = await prisma.lesson.create({
      data: { chapterId: chapter.id, title: `合成课时 ${orderIndex}`, orderIndex },
      select: { id: true },
    });
    await prisma.lessonContent.create({
      data: { lessonId: lesson.id, status: 'ready', blocks: [{ id: 'b1', type: 'text', text: '合成内容' }] },
    });
    lessons.push(lesson.id);
  }
  await prisma.enrollment.create({ data: { userId: owner, courseId: course.id, source: 'direct' } });
  const project = await prisma.learningProject.create({
    data: {
      userId: owner,
      courseId: course.id,
      createRequestKey: randomUUID(),
      seedText: '合成已有问题',
      status: 'learning',
      progressPercent: 40,
      planSnapshot: { title: '合成蓝图' },
      planApprovedAt: new Date(),
      activeLessonId: null,
    },
    select: { id: true },
  });
  return { projectId: project.id, courseId: course.id, lessonIds: lessons };
}

// ---------- 6. 用例 ----------
async function runPrivateCourseCases() {
  const idempotencyKey = randomUUID();
  const dto = { question: '合成问题：同一问题如何只生成一次私人课？', targetLevel: 'Beginner', availableMinutes: 60 };

  const created = await projects.create(owner, idempotencyKey, dto);
  const replay = await projects.create(owner, idempotencyKey, dto);
  createdCourseIds.push(created.courseId);

  check('A1', '同一问题复用幂等键返回同一项目', created, replay);
  check('A2', '创建返回 planning 状态', 'planning', created.status);
  check('A3', '幂等只落一条项目', 1, await prisma.learningProject.count({
    where: { userId: owner, createRequestKey: idempotencyKey },
  }));
  check('A4', '幂等只落一个生成任务', 1, await prisma.aiGenerationJob.count({
    where: { projectId: created.projectId },
  }));
  check('A5', '幂等只落一门私人课', 1, await prisma.course.count({
    where: { ownerUserId: owner, origin: 'ai_personal', visibility: 'private', id: created.courseId },
  }));
  check('A6', '报名与 direct 授权各一条', [1, 1], [
    await prisma.enrollment.count({ where: { userId: owner, courseId: created.courseId } }),
    await prisma.enrollmentGrant.count({ where: { userId: owner, targetId: created.courseId, source: 'direct' } }),
  ]);
  check('A7', '预算只预留一次（mock，未写预算表）', ['course_plan'], budgetCalls);
  // 内容安全先于幂等查重（learning-projects.service.ts:100）：首次与重放各判定一次，
  // 预算与入队仍只一次。快照数组，避免后续用例追加调用影响已记录的实际值。
  const questionLength = dto.question.trim().length;
  check('A8', '内容策略对首次与重放各判定一次且问题长度正确（mock，无模型）',
    [questionLength, questionLength], contentSafetyCalls.slice());

  await rejects('A9', '同一幂等键换问题被拒', 'ConflictException',
    () => projects.create(owner, idempotencyKey, { ...dto, question: '合成问题：另一个问题？' }));

  // 权限隔离：私有资源把越权与不存在折叠成 404。
  const detail = await projects.getProject(created.projectId, ownerPrincipal);
  check('B1', 'owner 可读自己的私人课', created.projectId, detail.id);
  await rejects('B2', '他人读取私人课 404', 'NotFoundException',
    () => projects.getProject(created.projectId, otherPrincipal));
  await rejects('B3', '匿名读取私人课 404', 'NotFoundException',
    () => projects.getProject(created.projectId, {}));
  check('B4', '管理员可读私人课', created.projectId,
    (await projects.getProject(created.projectId, adminPrincipal)).id);
  await rejects('B5', '他人读取生成任务 404', 'NotFoundException',
    () => projects.getJob(created.projectId, created.jobId, otherPrincipal));
  check('B6', 'owner 读取生成任务', created.jobId,
    (await projects.getJob(created.projectId, created.jobId, ownerPrincipal)).id);

  return created;
}

async function runExistingProjectCases() {
  const fixture = await seedExistingProject();
  const { projectId, lessonIds } = fixture;

  const before = await projects.getProject(projectId, ownerPrincipal);
  check('C1', '无活动课时时回到蓝图页', `/ai-courses/${projectId}/plan`, before.continueHref);

  const occurredAt = new Date(Date.now() + 1_000).toISOString();
  await projects.updateActivity(projectId, ownerPrincipal, {
    lessonId: lessonIds[1], blockId: 'b1', blockOffset: 12, occurredAt,
  });
  const resumed = await projects.getProject(projectId, ownerPrincipal);
  check('C2', '课时恢复后 continueHref 指向该课时', `/ai-courses/${projectId}/learn/${lessonIds[1]}`, resumed.continueHref);
  check('C3', '课时恢复保留块位置', ['b1', 12], [resumed.activeBlockId, resumed.activeBlockOffset]);
  // 比较时间戳而非字符串，避免 MySQL DATETIME 精度取整造成的假失败。
  check('C4', '课时恢复写入最近访问时间', new Date(occurredAt).getTime(),
    resumed.lastAccessedAt ? new Date(resumed.lastAccessedAt).getTime() : null);

  await rejects('C5', '他人写学习活动 404', 'NotFoundException', () => projects.updateActivity(projectId, otherPrincipal, {
    lessonId: lessonIds[0], occurredAt,
  }));
  await rejects('C6', '跨课程课时 404', 'NotFoundException', () => projects.updateActivity(projectId, ownerPrincipal, {
    lessonId: randomUUID(), occurredAt,
  }));

  await projects.archive(projectId, ownerPrincipal);
  const archived = await projects.getProject(projectId, ownerPrincipal);
  check('C7', '归档后仍可读且 continueHref 不变', ['archived', `/ai-courses/${projectId}/learn/${lessonIds[1]}`],
    [archived.status, archived.continueHref]);
  const restored = await projects.restore(projectId, ownerPrincipal);
  check('C8', '恢复后回到学习态并保留课时', ['learning', `/ai-courses/${projectId}/learn/${lessonIds[1]}`],
    [restored.status, restored.continueHref]);
  check('C9', '归档/恢复不触碰真实队列（mock 记录为空）', [], jobQueueCalls);
}

async function runWorksCases() {
  const submission = {
    workId: randomUUID(),
    baseVersion: 0,
    requestId: randomUUID(),
    title: '合成作品',
    byline: '合成署名',
    scenes: [{ heading: '先想一想', text: '公开的自写文字' }],
    allowRemix: true,
    confirmPublic: true,
  };
  createdWorkIds.push(submission.workId);

  const pending = await works.submit(topicKey, owner, submission);
  check('D1', '自写公开文字进入待审', 'pending', pending.status);
  check('D2', '待审作品不公开', [], await works.publicWorks(topicKey));

  await rejects('D3', '作者不能自审', 'ForbiddenException',
    () => works.review(topicKey, submission.workId, owner, { version: 1, decision: 'publish' }));

  const published = await works.review(topicKey, submission.workId, admin, { version: 1, decision: 'publish' });
  check('D4', '他人发布后状态为 published', 'published', published.status);
  const visible = await works.publicWorks(topicKey);
  check('D5', '发布后公开可见且不带作者标识', [submission.workId, false],
    [visible[0]?.workId, Object.hasOwn(visible[0] ?? {}, 'authorId')]);

  const receiptBefore = await works.exactReceipt(topicKey, owner, submission.requestId);
  check('D6', '发布后作者可查原始回执', [submission.workId, 1, submission.requestId],
    [receiptBefore.workId, receiptBefore.version, receiptBefore.requestId]);

  await works.takedown(topicKey, submission.workId, admin, { version: 1, reason: '合成撤回原因' });
  check('D7', '撤下后公开列表为空', [], await works.publicWorks(topicKey));
  check('D8', '撤下写审核日志', 1, await prisma.auditLog.count({
    where: { entityId: submission.workId, action: 'TOPIC_WORK_TAKEDOWN', userId: admin },
  }));

  const receiptAfter = await works.exactReceipt(topicKey, owner, submission.requestId);
  check('D9', '撤下后原回执仍可查', receiptBefore, receiptAfter);
  await rejects('D10', '他人查不到该回执', 'NotFoundException',
    () => works.exactReceipt(topicKey, other, submission.requestId));
  check('D11', '模拟绑定无写入型外网调用', true,
    scionCalls.length > 0 && scionCalls.every((call) => call.startsWith('repo ')));
}

// ---------- 7. 清理（仅本次创建的对象）----------
let cleanupFailures = 0;
async function cleanup() {
  const steps = [
    () => prisma.topicHelp.deleteMany({ where: { userId: { in: userIds } } }),
    () => prisma.topicWorkVersion.deleteMany({ where: { authorId: { in: userIds }, sourceWorkId: { not: null } } }),
    () => prisma.topicWorkVersion.deleteMany({ where: { authorId: { in: userIds } } }),
    () => prisma.topicWork.deleteMany({ where: { authorId: { in: userIds } } }),
    () => prisma.topicSpace.deleteMany({ where: { key: topicKey } }),
    () => prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } }),
    () => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }),
    () => prisma.learningEvent.deleteMany({ where: { userId: { in: userIds } } }),
    // 课程删除会级联本次项目 / 章节 / 课时 / 任务；ownerUserId 为 Restrict，必须先于用户删除。
    () => prisma.course.deleteMany({ where: { ownerUserId: { in: userIds } } }),
    () => prisma.learningProject.deleteMany({ where: { userId: { in: userIds } } }),
    () => prisma.user.deleteMany({ where: { id: { in: userIds } } }),
  ];
  for (const step of steps) {
    try {
      await step();
    } catch {
      cleanupFailures += 1;
    }
  }
}

// ---------- 8. 执行 ----------
let fatal = null;
try {
  await prisma.$connect();
  await seedUsers();
  await runPrivateCourseCases();
  await runExistingProjectCases();
  await runWorksCases();
} catch (error) {
  // 原始异常可能带查询参数或连接串，只保留类型与 Prisma 错误码。
  fatal = `${error?.constructor?.name ?? 'Error'}${error?.code ? ` (${error.code})` : ''}`;
} finally {
  await cleanup();
  await prisma.$disconnect().catch(() => undefined);
}

const failed = scenarios.filter((scenario) => !scenario.pass);
console.log('S30 studio-private-course · 隔离 MySQL 集成验收');
console.log(`环境：node ${process.version}；@secondplanet/api ${apiVersion}（运行时读自工作区 apps/api/package.json）；数据库=已校验的本机隔离 topic_test；代码版本以本次工作区源码副本为准，运行时未做版本库比对`);
console.log('依赖边界：真实 PrismaService / LearningProjectsService / ProjectAccessPolicyService / EnrollmentGrantsService / TopicWorksService；mock job queue、预算、内容策略、Scion 绑定');
// 逐场景只打印固定 id、场景名与 pass/fail；expected / actual 仅用于断言比较，
// 不进日志（业务字段、requestId 等一律不回显）。
for (const scenario of scenarios) {
  console.log(`[${scenario.pass ? 'PASS' : 'FAIL'}] ${scenario.id} ${scenario.name}`);
}
console.log(`用例：${scenarios.length - failed.length}/${scenarios.length} 通过；清理失败步骤=${cleanupFailures}${fatal ? `；执行中断=${fatal}` : ''}`);
if (fatal || failed.length || cleanupFailures) {
  console.error('[S30] 验收未通过');
  process.exit(1);
}
console.log('[S30] 验收通过');
