/**
 * QA 独立验收 #29 · AI 话题（提问 + 作品）
 *
 * 契约来源：packages/shared-types/src/topics.ts、docs/OPEN_GRAVITY_TOPICS.md。
 * 前端入口：/labs/topics 与 /labs/topics/:key
 *   - 提问：apps/web/src/features/topics/TopicsPage.tsx（Ask / Discussion）
 *   - 作品：TopicWorksSection / WorkComposer / WorkSceneReader / WorkReviewPanel
 *
 * 隔离约束：
 *   - 所有 /api/** 请求由本文件的路由 mock 应答，绝不落到真实后端；
 *   - 非本机 origin 的请求一律 abort，并记录到 externalCalls；
 *   - 全部为合成数据，不使用真实账号、仓库或凭据，不创建任何真实对象；
 *   - 只读断言，不修改产品代码。
 *
 * 覆盖：桌面 / 移动端（Playwright 两个 project 都会跑）/ 纯键盘；
 *      提问预览 → 明确确认 → 失败不报成功 → 离线重试与幂等重放 → 草稿保留；
 *      只读话题与未登录；作品公开阅读、翻页、纯文本原样展示、独立分享无 Issue、
 *      两作者同题共存、投稿 / 修订 / 改编、409 冲突保留草稿、有帮助反馈（含刷新后重读）、
 *      管理员审核（退回必写原因、不能自审、失败可重试）、权限隔离。
 *
 * 服务端并发、审核事务、重放与通知由后端另做真实隔离 MySQL 集成测试，本文件不覆盖。
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

const TOPICS_BASE = '/api/v1/site/topics';
const TOKEN_PREFIX = 'fixture-';

interface TopicSummary {
  key: string;
  name: string;
  repository: string;
  allowQuestions: boolean;
  allowWorks?: boolean;
}

interface TopicQuestion {
  topicKey: string;
  number: number;
  title: string;
  state: 'open' | 'closed';
}

interface TopicScene {
  heading: string;
  text: string;
}

type WorkStatus = 'pending' | 'returned' | 'failed' | 'published';

interface WorkRecord {
  topicKey: string;
  workId: string;
  version: number;
  title: string;
  byline: string;
  scenes: TopicScene[];
  allowRemix: boolean;
  questionNumbers: number[];
  derivedFrom?: { topicKey: string; workId: string; version: number };
  sourceByline?: string;
  status: WorkStatus;
  reviewNote?: string;
  /** 仅 mock 使用：作者账号，用于 mine 隔离与「不能自审」 */
  authorId: string;
}

interface Account {
  id: string;
  role: 'student' | 'admin' | 'instructor';
  name: string;
  email: string;
}

interface QuestionPost {
  key: string;
  body: Record<string, unknown>;
}

interface WorkPost {
  key: string;
  body: Record<string, unknown>;
  userId: string | null;
}

interface ReviewPost {
  key: string;
  workId: string;
  body: Record<string, unknown>;
  userId: string | null;
}

interface HelpPost {
  key: string;
  workId: string;
  body: Record<string, unknown>;
  userId: string | null;
  /** 仅 mock 使用：只有成功（200）的反馈才同步到 GET /works/help 的结果里 */
  ok: boolean;
}

// ── 合成数据 ────────────────────────────────────────────────────────────────
const askTopic: TopicSummary = {
  key: 'scion',
  name: 'Scion 入门',
  repository: 'user/example/scion-knowledge',
  allowQuestions: true,
  allowWorks: false,
};
const secondAskTopic: TopicSummary = {
  key: 'agent',
  name: 'Agent 实践',
  repository: 'user/example/agent-knowledge',
  allowQuestions: true,
  allowWorks: false,
};
const worksTopic: TopicSummary = {
  key: 'studio',
  name: '共创话题',
  repository: 'user/example/studio-knowledge',
  allowQuestions: true,
  allowWorks: true,
};
const worksOnlyTopic: TopicSummary = {
  key: 'gallery',
  name: '作品展廊',
  repository: 'user/example/gallery-knowledge',
  allowQuestions: false,
  allowWorks: true,
};
const readOnlyTopic: TopicSummary = {
  key: 'archive',
  name: '归档话题',
  repository: 'user/example/archive-knowledge',
  allowQuestions: false,
  allowWorks: false,
};

const author: Account = {
  id: 'author-1',
  role: 'student',
  name: '小雨',
  email: 'author@example.test',
};
const admin: Account = {
  id: 'admin-1',
  role: 'admin',
  name: '管理员',
  email: 'admin@example.test',
};
const reader: Account = { ...author, id: 'reader-1', name: '小林', email: 'reader@example.test' };
const ACCOUNTS: Record<string, Account> = { [author.id]: author, [admin.id]: admin, [reader.id]: reader };

function seedQuestions(): Record<string, TopicQuestion[]> {
  return {
    scion: [
      { topicKey: 'scion', number: 41, title: '如何把课程内容同步到知识仓库？', state: 'open' },
      { topicKey: 'scion', number: 42, title: 'Scion 路径变更后如何迁移旧链接？', state: 'closed' },
      { topicKey: 'scion', number: 43, title: '可以只用键盘完成提问吗', state: 'open' },
    ],
    agent: [{ topicKey: 'agent', number: 7, title: 'Agent 评测集怎么搭？', state: 'open' }],
    studio: [
      { topicKey: 'studio', number: 41, title: '并行编辑时如何避免互相覆盖？', state: 'open' },
      { topicKey: 'studio', number: 42, title: '旧链接迁移要不要通知读者？', state: 'closed' },
    ],
    gallery: [{ topicKey: 'gallery', number: 9, title: '展廊里的作品如何被引用？', state: 'open' }],
    archive: [{ topicKey: 'archive', number: 3, title: '归档前的最后一条讨论', state: 'closed' }],
  };
}

function seedWorks(): WorkRecord[] {
  return [
    {
      topicKey: 'studio',
      workId: '11111111-1111-4111-8111-111111111111',
      version: 2,
      title: '一页看懂并行编辑',
      byline: '小雨',
      authorId: author.id,
      scenes: [
        { heading: '第一步：先拉取分支', text: '开始改之前先拉取远端分支。' },
        { heading: '第二步：解决冲突', text: '<b>这里不会加粗</b>，只按纯文本原样展示。' },
      ],
      allowRemix: true,
      questionNumbers: [],
      status: 'published',
    },
    {
      topicKey: 'studio',
      workId: '22222222-2222-4222-8222-222222222222',
      version: 1,
      title: '另一位作者的同题讲解',
      byline: '阿树',
      authorId: 'author-2',
      scenes: [{ heading: '同题不同讲法', text: '同一话题下的第二部作品。' }],
      allowRemix: false,
      questionNumbers: [41],
      status: 'published',
    },
    {
      topicKey: 'studio',
      workId: '33333333-3333-4333-8333-333333333333',
      version: 1,
      title: '被退回的草稿作品',
      byline: '小雨',
      authorId: author.id,
      scenes: [{ heading: '草稿页', text: '这一版还没写完。' }],
      allowRemix: true,
      questionNumbers: [],
      status: 'returned',
      reviewNote: '请补充第二页的结论。',
    },
    {
      topicKey: 'studio',
      workId: '44444444-4444-4444-8444-444444444444',
      version: 1,
      title: '待审核的他人作品',
      byline: '阿树',
      authorId: 'author-2',
      scenes: [{ heading: '待审第一页', text: '等待管理员审核。' }],
      allowRemix: true,
      questionNumbers: [],
      status: 'pending',
    },
    {
      topicKey: 'studio',
      workId: '55555555-5555-4555-8555-555555555555',
      version: 1,
      title: '发布失败可重试的作品',
      byline: '阿树',
      authorId: 'author-2',
      scenes: [{ heading: '失败第一页', text: '上一次发布没有成功。' }],
      allowRemix: false,
      questionNumbers: [],
      status: 'failed',
      reviewNote: '上游发布通道超时。',
    },
    {
      topicKey: 'studio',
      workId: '66666666-6666-4666-8666-666666666666',
      version: 1,
      title: '管理员自己的待审作品',
      byline: '管理员',
      authorId: admin.id,
      scenes: [{ heading: '自审测试页', text: '管理员不能审核自己提交的作品。' }],
      allowRemix: true,
      questionNumbers: [],
      status: 'pending',
    },
    {
      topicKey: 'gallery',
      workId: '77777777-7777-4777-8777-777777777777',
      version: 1,
      title: '展廊里的独立作品',
      byline: '阿树',
      authorId: 'author-2',
      scenes: [{ heading: '独立分享', text: '不关联任何 Issue。' }],
      allowRemix: true,
      questionNumbers: [],
      status: 'published',
    },
  ];
}

const ASK_LABEL = '写下可以公开的问题，不要填写私人信息。';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface MockState {
  user: Account | null;
  topics: TopicSummary[];
  questions: Record<string, TopicQuestion[]>;
  works: WorkRecord[];
  hasMore: boolean;
  questionPosts: QuestionPost[];
  workPosts: WorkPost[];
  reviewPosts: ReviewPost[];
  helpPosts: HelpPost[];
  /** 契约外的请求体 / 字段 —— 出现即说明客户端没按严格契约发请求 */
  rejected: string[];
  apiCalls: string[];
  /** 落在 topics 前缀下但本 mock 没有显式处理的调用 */
  unexpectedTopicCalls: string[];
  /** 作品接口调用记录 */
  worksCalls: string[];
  /** 被拦截的外网请求 */
  externalCalls: string[];
  failTopicList: number;
  failQuestionList: number;
  failWorksList: number;
  offlineQuestionPosts: number;
  errorQuestionPosts: number;
  lostResponseQuestionPosts: number;
  offlineWorkPosts: number;
  errorWorkPosts: number;
  lostResponseWorkPosts: number;
  /** 审核「批准发布」后的结果：默认 published，可注入 failed */
  publishOutcome: WorkStatus;
  failHelpPosts: number;
  /** 模拟「另一端已先提交一版」：下一次投稿会被判为 409 */
  forceConflictOnce: boolean;
  nextNumber: number;
  questionIdempotency: Map<string, TopicQuestion>;
  workIdempotency: Map<string, WorkRecord>;
}

interface InstallOptions {
  user?: Account | null;
  topics?: TopicSummary[];
  questions?: Record<string, TopicQuestion[]>;
  works?: WorkRecord[];
  hasMore?: boolean;
}

/**
 * 拦截整个页面的网络：
 *   - 外网 → abort（并记录）
 *   - /api/** → 由本文件应答
 *   - 其余同源资源 → 放行给本地 dev server
 */
async function installApi(page: Page, options: InstallOptions = {}): Promise<MockState> {
  const state: MockState = {
    user: options.user ?? null,
    topics: options.topics ?? [askTopic, secondAskTopic, worksTopic, worksOnlyTopic, readOnlyTopic],
    questions: options.questions ?? seedQuestions(),
    works: options.works ?? seedWorks(),
    hasMore: options.hasMore ?? true,
    questionPosts: [],
    workPosts: [],
    reviewPosts: [],
    helpPosts: [],
    rejected: [],
    apiCalls: [],
    unexpectedTopicCalls: [],
    worksCalls: [],
    externalCalls: [],
    failTopicList: 0,
    failQuestionList: 0,
    failWorksList: 0,
    offlineQuestionPosts: 0,
    errorQuestionPosts: 0,
    lostResponseQuestionPosts: 0,
    offlineWorkPosts: 0,
    errorWorkPosts: 0,
    lostResponseWorkPosts: 0,
    publishOutcome: 'published',
    failHelpPosts: 0,
    forceConflictOnce: false,
    nextNumber: 120,
    questionIdempotency: new Map(),
    workIdempotency: new Map(),
  };

  if (state.user) {
    await page.addInitScript((token: string) => {
      sessionStorage.setItem('aicourse.accessToken', token);
    }, TOKEN_PREFIX + state.user.id);
  }

  /**
   * 由本路由闭包内的 helpPosts 推导「我标记过有帮助的已发布版本」：
   * 只重放成功（ok）的 POST，按到达顺序生效；失败 / 被拒绝的反馈不改变任何状态。
   * 与服务端一致：只回本人、且该版本在当前话题下仍为 published 的记录。
   */
  function helpfulMarks(topicKey: string, userId: string): Array<{ workId: string; version: number }> {
    const marks = new Map<string, { workId: string; version: number }>();
    for (const post of state.helpPosts) {
      if (!post.ok || post.userId !== userId || post.key !== topicKey) continue;
      const version = Number(post.body.version);
      const markKey = `${post.workId}@${version}`;
      if (post.body.helpful === true) marks.set(markKey, { workId: post.workId, version });
      else marks.delete(markKey);
    }
    return Array.from(marks.values()).filter(mark =>
      state.works.some(
        work =>
          work.topicKey === topicKey &&
          work.workId === mark.workId &&
          work.version === mark.version &&
          work.status === 'published',
      ),
    );
  }

  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') {
      state.externalCalls.push(`${request.method()} ${url.href}`);
      await route.abort();
      return;
    }
    if (!url.pathname.startsWith('/api/')) {
      await route.continue();
      return;
    }

    const method = request.method();
    const path = url.pathname.replace(/\/+$/, '') || '/';
    state.apiCalls.push(`${method} ${path}`);
    const json = (status: number, body: unknown) => route.fulfill({ status, json: body });

    const authorization = request.headers()['authorization'] ?? '';
    const token = authorization.replace(/^Bearer\s+/i, '');
    const currentUser = token.startsWith(TOKEN_PREFIX)
      ? ACCOUNTS[token.slice(TOKEN_PREFIX.length)] ?? null
      : null;

    // ── 身份与站点基础数据 ────────────────────────────────────────────────
    if (path.endsWith('/auth/refresh')) {
      return state.user
        ? json(200, { user: state.user, accessToken: TOKEN_PREFIX + state.user.id })
        : json(401, { message: '未登录' });
    }
    if (path.endsWith('/users/me')) {
      return currentUser ? json(200, currentUser) : json(401, { message: '未登录' });
    }
    if (path.endsWith('/auth/providers')) return json(200, { providers: [] });
    if (path.endsWith('/auth/identities')) return json(200, []);
    if (path.endsWith('/chat/capabilities')) return json(200, { enabled: false });
    if (path.endsWith('/ai-personal-courses/capabilities')) return json(200, { enabled: false });
    if (path.endsWith('/site-settings')) return json(200, {});
    if (path.endsWith('/footer-columns') || path.endsWith('/top-nav')) return json(200, []);

    // ── 话题目录 ─────────────────────────────────────────────────────────
    if (path === TOPICS_BASE) {
      if (method !== 'GET') {
        state.unexpectedTopicCalls.push(`${method} ${path}`);
        return json(405, { message: '目录只读' });
      }
      if (state.failTopicList > 0) {
        state.failTopicList -= 1;
        return json(502, { message: '目录暂不可用' });
      }
      return json(200, state.topics);
    }

    // ── 提问 ─────────────────────────────────────────────────────────────
    const questionMatch = path.match(new RegExp(`^${TOPICS_BASE}/([^/]+)/questions$`));
    if (questionMatch) {
      const key = decodeURIComponent(questionMatch[1]);
      if (method === 'GET') {
        if (state.failQuestionList > 0) {
          state.failQuestionList -= 1;
          return json(502, { message: 'Scion 暂不可用' });
        }
        const list = state.questions[key];
        if (!list) return json(404, { message: '未知话题' });
        return json(200, { questions: list, hasMore: state.hasMore });
      }
      if (method === 'POST') {
        let body: Record<string, unknown> = {};
        try {
          body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
        } catch {
          body = {};
        }
        state.questionPosts.push({ key, body });

        const fields = Object.keys(body).sort().join(',');
        if (
          fields !== 'confirmPublic,requestId,title' ||
          body.confirmPublic !== true ||
          typeof body.title !== 'string' ||
          typeof body.requestId !== 'string'
        ) {
          state.rejected.push(`question ${key}: ${JSON.stringify(body)}`);
          return json(400, { message: '只接受 title / confirmPublic / requestId' });
        }

        const idemKey = `${key}|${String(body.requestId)}`;
        const replay = state.questionIdempotency.get(idemKey);
        if (replay) return json(200, replay);

        if (state.offlineQuestionPosts > 0) {
          state.offlineQuestionPosts -= 1;
          await route.abort('failed');
          return;
        }
        if (state.errorQuestionPosts > 0) {
          state.errorQuestionPosts -= 1;
          return json(502, { message: '上游失败' });
        }

        const created: TopicQuestion = {
          topicKey: key,
          number: state.nextNumber++,
          title: body.title as string,
          state: 'open',
        };
        state.questionIdempotency.set(idemKey, created);
        state.questions[key] = [created, ...(state.questions[key] ?? [])];

        if (state.lostResponseQuestionPosts > 0) {
          state.lostResponseQuestionPosts -= 1;
          await route.abort('timedout');
          return;
        }
        return json(201, created);
      }
      state.unexpectedTopicCalls.push(`${method} ${path}`);
      return json(405, { message: '不支持的方法' });
    }

    // ── 作品 ─────────────────────────────────────────────────────────────
    if (path.startsWith(`${TOPICS_BASE}/`) && path.includes('/works')) {
      state.worksCalls.push(`${method} ${path}`);
      const parts = path.slice(TOPICS_BASE.length + 1).split('/');
      const key = decodeURIComponent(parts[0]);
      const tail = parts.slice(1).join('/'); // works | works/mine | works/review | works/:id/review | works/:id/help

      if (tail === 'works' && method === 'GET') {
        if (state.failWorksList > 0) {
          state.failWorksList -= 1;
          return json(502, { message: '作品列表暂不可用' });
        }
        return json(200, state.works.filter(w => w.topicKey === key && w.status === 'published'));
      }

      if (tail === 'works/mine' && method === 'GET') {
        if (!currentUser) return json(401, { message: '未登录' });
        const mine = state.works.filter(w => w.topicKey === key && w.authorId === currentUser.id);
        const latest = new Map<string, WorkRecord>();
        for (const work of mine) {
          const known = latest.get(work.workId);
          if (!known || work.version > known.version) latest.set(work.workId, work);
        }
        return json(200, Array.from(latest.values()));
      }

      if (tail === 'works/review' && method === 'GET') {
        if (!currentUser) return json(401, { message: '未登录' });
        if (currentUser.role !== 'admin') return json(403, { message: '仅管理员可访问审核队列' });
        return json(
          200,
          state.works.filter(
            w => w.topicKey === key && (w.status === 'pending' || w.status === 'failed'),
          ),
        );
      }

      if (tail === 'works/help' && method === 'GET') {
        // GET /works/help：仅登录本人 + 话题开放作品时返回 Array<{ workId, version }>。
        if (!currentUser) return json(401, { message: '未登录' });
        const topic = state.topics.find(item => item.key === key);
        if (!topic) return json(404, { message: '没有这个话题' });
        if (topic.allowWorks !== true) return json(403, { message: '这个话题暂未开放作品' });
        return json(200, helpfulMarks(key, currentUser.id));
      }

      if (tail === 'works' && method === 'POST') {
        let body: Record<string, unknown> = {};
        try {
          body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
        } catch {
          body = {};
        }
        state.workPosts.push({ key, body, userId: currentUser?.id ?? null });
        if (!currentUser) return json(401, { message: '未登录' });

        const allowed = [
          'allowRemix',
          'baseVersion',
          'byline',
          'confirmPublic',
          'derivedFrom',
          'questionNumbers',
          'requestId',
          'scenes',
          'title',
          'workId',
        ];
        const extra = Object.keys(body).filter(field => !allowed.includes(field));
        const scenes = body.scenes;
        const scenesOk =
          Array.isArray(scenes) &&
          scenes.length >= 1 &&
          scenes.length <= 20 &&
          scenes.every(
            scene =>
              scene &&
              typeof scene === 'object' &&
              Object.keys(scene as object).sort().join(',') === 'heading,text' &&
              typeof (scene as TopicScene).heading === 'string' &&
              typeof (scene as TopicScene).text === 'string',
          );
        const questionNumbersOk =
          Array.isArray(body.questionNumbers) &&
          body.questionNumbers.every(value => typeof value === 'number');
        if (
          extra.length > 0 ||
          typeof body.workId !== 'string' ||
          !UUID_PATTERN.test(body.workId) ||
          typeof body.requestId !== 'string' ||
          !UUID_PATTERN.test(body.requestId) ||
          typeof body.baseVersion !== 'number' ||
          typeof body.title !== 'string' ||
          typeof body.byline !== 'string' ||
          typeof body.allowRemix !== 'boolean' ||
          body.confirmPublic !== true ||
          !scenesOk ||
          !questionNumbersOk
        ) {
          state.rejected.push(`work ${key}: ${JSON.stringify(body)}`);
          return json(400, { message: '投稿字段不符合 TopicSubmission 契约' });
        }

        const idemKey = `${key}|${String(body.requestId)}`;
        const replay = state.workIdempotency.get(idemKey);
        if (replay) return json(200, replay);

        if (state.offlineWorkPosts > 0) {
          state.offlineWorkPosts -= 1;
          await route.abort('failed');
          return;
        }
        if (state.errorWorkPosts > 0) {
          state.errorWorkPosts -= 1;
          return json(502, { message: '上游失败' });
        }

        if (state.forceConflictOnce) {
          state.forceConflictOnce = false;
          // 模拟另一端已经先提交了一版：服务端当前版本变为 v1，客户端仍按旧基准提交。
          state.works.push({
            topicKey: key,
            workId: body.workId as string,
            version: 1,
            title: body.title as string,
            byline: body.byline as string,
            scenes: [{ heading: '另一端先提交的页', text: '别人先提交了。' }],
            allowRemix: true,
            questionNumbers: [],
            status: 'pending',
            authorId: currentUser.id,
          });
        }

        const existing = state.works.filter(
          w => w.topicKey === key && w.workId === body.workId && w.authorId === currentUser.id,
        );
        const currentVersion = existing.reduce((max, w) => Math.max(max, w.version), 0);
        if (Number(body.baseVersion) !== currentVersion) {
          return json(409, { message: `该作品当前版本为 v${currentVersion}` });
        }

        const derivedFrom = body.derivedFrom as WorkRecord['derivedFrom'] | undefined;
        const created: WorkRecord = {
          topicKey: key,
          workId: body.workId as string,
          version: currentVersion + 1,
          title: body.title as string,
          byline: body.byline as string,
          scenes: (scenes as TopicScene[]).map(scene => ({
            heading: scene.heading,
            text: scene.text,
          })),
          allowRemix: body.allowRemix as boolean,
          questionNumbers: (body.questionNumbers as number[]).slice(),
          derivedFrom: derivedFrom ? { ...derivedFrom } : undefined,
          sourceByline: derivedFrom
            ? state.works.find(w => w.workId === derivedFrom.workId)?.byline
            : undefined,
          status: 'pending',
          authorId: currentUser.id,
        };
        state.workIdempotency.set(idemKey, created);
        state.works.push(created);

        if (state.lostResponseWorkPosts > 0) {
          state.lostResponseWorkPosts -= 1;
          await route.abort('timedout');
          return;
        }
        return json(201, created);
      }

      const reviewMatch = tail.match(/^works\/([^/]+)\/review$/);
      if (reviewMatch && method === 'POST') {
        const workId = decodeURIComponent(reviewMatch[1]);
        let body: Record<string, unknown> = {};
        try {
          body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
        } catch {
          body = {};
        }
        state.reviewPosts.push({ key, workId, body, userId: currentUser?.id ?? null });
        if (!currentUser) return json(401, { message: '未登录' });
        if (currentUser.role !== 'admin') return json(403, { message: '仅管理员可审核' });

        const fields = Object.keys(body).sort().join(',');
        if (
          fields !== 'decision,note,version' ||
          typeof body.version !== 'number' ||
          (body.decision !== 'publish' && body.decision !== 'return') ||
          typeof body.note !== 'string'
        ) {
          state.rejected.push(`review ${workId}: ${JSON.stringify(body)}`);
          return json(400, { message: '只接受 version / decision / note' });
        }
        if (body.decision === 'return' && (body.note as string).trim().length === 0) {
          state.rejected.push(`review ${workId}: 退回未写原因`);
          return json(400, { message: '退回必须填写原因' });
        }

        const target = state.works.filter(w => w.topicKey === key && w.workId === workId).at(-1);
        if (!target) return json(404, { message: '作品不存在' });
        if (target.authorId === currentUser.id) {
          return json(403, { message: '不能审核自己提交的作品' });
        }
        if (target.version !== body.version) {
          return json(409, { message: '该作品版本已更新' });
        }

        if (body.decision === 'return') {
          target.status = 'returned';
          target.reviewNote = body.note as string;
        } else if (state.publishOutcome === 'failed') {
          target.status = 'failed';
          target.reviewNote = '上游发布通道超时';
        } else {
          target.status = 'published';
          target.reviewNote = (body.note as string) || undefined;
        }
        return json(200, target);
      }

      const helpMatch = tail.match(/^works\/([^/]+)\/help$/);
      if (helpMatch && method === 'POST') {
        const workId = decodeURIComponent(helpMatch[1]);
        let body: Record<string, unknown> = {};
        try {
          body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
        } catch {
          body = {};
        }
        state.helpPosts.push({ key, workId, body, userId: currentUser?.id ?? null, ok: false });
        if (!currentUser) return json(401, { message: '未登录' });

        const fields = Object.keys(body).sort().join(',');
        if (fields !== 'helpful,version' || typeof body.helpful !== 'boolean' || typeof body.version !== 'number') {
          state.rejected.push(`help ${workId}: ${JSON.stringify(body)}`);
          return json(400, { message: '只接受 version / helpful' });
        }
        if (state.failHelpPosts > 0) {
          state.failHelpPosts -= 1;
          return json(502, { message: '反馈暂不可用' });
        }
        // 只有成功返回的反馈才改写「我的有帮助标记」；上面任何失败分支都不改状态。
        state.helpPosts[state.helpPosts.length - 1].ok = true;
        return json(200, { helpful: body.helpful });
      }

      state.unexpectedTopicCalls.push(`${method} ${path}`);
      return json(404, { message: '未覆盖的作品端点' });
    }

    if (path.startsWith(TOPICS_BASE)) {
      state.unexpectedTopicCalls.push(`${method} ${path}`);
      return json(404, { message: '本 spec 未覆盖的 topics 端点' });
    }
    // 其它 API 一律 404，绝不回落真实后端。
    return json(404, { message: `未 mock: ${path}` });
  });

  return state;
}

/** 纯键盘前进，直到目标控件拿到焦点；返回用了几次 Tab。 */
async function tabUntilFocused(page: Page, target: Locator, max = 60): Promise<number> {
  for (let index = 0; index < max; index += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return index;
    await page.keyboard.press('Tab');
  }
  throw new Error('键盘无法到达目标控件');
}

/** 等待下一次 GET /api/v1/site/topics/:key/works/help 的真实响应体，用于核对契约形状。 */
function helpGetResponse(page: Page, topicKey: string) {
  return page.waitForResponse(response => {
    const url = new URL(response.url());
    return (
      response.request().method() === 'GET' &&
      url.pathname.replace(/\/+$/, '') === `${TOPICS_BASE}/${topicKey}/works/help`
    );
  });
}

async function openTopic(page: Page, topic: TopicSummary) {
  await page.goto(`/labs/topics/${topic.key}`);
  await expect(page.getByRole('heading', { level: 1, name: topic.name })).toBeVisible();
}

async function fillWorkDraft(page: Page, title: string, byline: string, scenes: TopicScene[]) {
  await page.getByLabel('作品标题').fill(title);
  await page.getByLabel('公开署名').fill(byline);
  for (let index = 0; index < scenes.length; index += 1) {
    if (index > 0) await page.getByRole('button', { name: '添加场景页' }).click();
    await page.getByLabel(`场景标题（第 ${index + 1} 页）`).fill(scenes[index].heading);
    await page.getByLabel(`场景正文（第 ${index + 1} 页）`).fill(scenes[index].text);
  }
}

// ════════════════════════════════════════════════════════════════════════════
// 提问
// ════════════════════════════════════════════════════════════════════════════
test.describe('AI 话题 · 提问', () => {
  test('目录按 allowQuestions / allowWorks 给出正确入口文案', async ({ page }) => {
    await installApi(page, { user: author });
    await page.goto('/labs/topics');

    await expect(page.getByRole('heading', { level: 1, name: 'AI 话题' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Scion 入门/ })).toContainText('查看讨论或提问');
    await expect(page.getByRole('link', { name: /共创话题/ })).toContainText('查看讨论、作品或参与共创');
    await expect(page.getByRole('link', { name: /作品展廊/ })).toContainText('查看讨论与共创作品');
    await expect(page.getByRole('link', { name: /归档话题/ })).toContainText('查看讨论');
  });

  test('讨论可阅读、可搜索并外链到 Scion，写入接口不被触发', async ({ page, isMobile }) => {
    const state = await installApi(page, { user: author });
    await page.goto('/labs/topics');
    await page.getByRole('link', { name: /Scion 入门/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Scion 入门' })).toBeVisible();

    const list = page.getByRole('region', { name: '大家在问' });
    const openIssue = list.getByRole('link', { name: /#41/ });
    await expect(openIssue).toHaveAttribute(
      'href',
      'https://scion.opencsg.com/example/scion-knowledge/issues/41',
    );
    await expect(openIssue).toHaveAttribute('target', '_blank');
    await expect(openIssue).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(list.getByText('#41 · 讨论中')).toBeVisible();
    await expect(list.getByText('#42 · 讨论已结束')).toBeVisible();
    await expect(list.getByText('仅展示最近 50 条。')).toBeVisible();
    await expect(list.getByRole('link', { name: '查看仓库全部讨论 ↗' })).toHaveAttribute(
      'href',
      'https://scion.opencsg.com/example/scion-knowledge/issues',
    );

    const search = page.getByRole('searchbox', { name: '查找已有问题' });
    await search.fill('迁移');
    await expect(list.getByRole('link', { name: /#42/ })).toBeVisible();
    await expect(list.getByRole('link', { name: /#41/ })).toHaveCount(0);
    await search.fill('完全不存在的关键词');
    await expect(list.getByText('最近的问题中没有匹配项。')).toBeVisible();

    // 「向社区提问 ↓」是窄屏快捷入口，桌面端不显示。
    const jump = page.getByRole('link', { name: '向社区提问 ↓' });
    if (isMobile) await expect(jump).toBeVisible();
    else await expect(jump).toBeHidden();

    expect(state.questionPosts).toEqual([]);
    expect(state.unexpectedTopicCalls).toEqual([]);
  });

  test('移动端可跳到提问区，页面无横向溢出', async ({ page, isMobile }) => {
    test.skip(!isMobile, '仅移动端 project 验证');
    const state = await installApi(page, { user: author });
    await openTopic(page, askTopic);

    await page.getByRole('link', { name: '向社区提问 ↓' }).click();
    const ask = page.getByRole('region', { name: '请社区补充' });
    await expect(ask).toBeInViewport();
    await expect(ask.getByLabel(ASK_LABEL)).toBeVisible();
    await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(state.questionPosts).toEqual([]);
  });

  test('预览阶段不发任何写请求，返回修改保留草稿', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, askTopic);

    const input = page.getByLabel(ASK_LABEL);
    const title = '预览阶段不应发出任何请求';
    await input.fill(title);
    await page.getByRole('button', { name: '预览公开内容' }).click();

    const preview = page.getByRole('region', { name: '确认公开内容' });
    await expect(preview.getByText(title, { exact: true })).toBeVisible();
    await expect(preview).toContainText(
      '将由 OpenGravity 代为发布到 Scion 公开仓库 user/example/scion-knowledge',
    );
    await expect(preview).toContainText('所有人都能看到这个标题');
    expect(state.questionPosts).toEqual([]);

    await page.getByRole('button', { name: '返回修改' }).click();
    await expect(page.getByRole('region', { name: '请社区补充' })).toBeVisible();
    await expect(input).toHaveValue(title);
    expect(state.questionPosts).toEqual([]);
  });

  test('已有相似讨论时先提示，不阻止用户继续提问', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, askTopic);

    await page.getByLabel(ASK_LABEL).fill('如何把课程内容同步到知识仓库?');
    await expect(page.getByText('已有类似讨论，可以先看看。')).toBeVisible();
    await expect(page.getByRole('button', { name: '预览公开内容' })).toBeEnabled();
    expect(state.questionPosts).toEqual([]);
  });

  test('标题边界：过短、纯空格、多行都不能进入预览', async ({ page }) => {
    await installApi(page, { user: author });
    await openTopic(page, askTopic);

    const input = page.getByLabel(ASK_LABEL);
    const preview = page.getByRole('button', { name: '预览公开内容' });
    await expect(preview).toBeDisabled();

    await input.fill('太短');
    await expect(preview).toBeDisabled();

    await input.fill('    ');
    await expect(preview).toBeDisabled();

    await input.fill('第一行\n第二行');
    await expect(preview).toBeDisabled();

    // min(4)：恰好 4 个字符应当可用。
    await input.fill('四个字符');
    await expect(preview).toBeEnabled();

    await input.fill('a'.repeat(120));
    await expect(preview).toBeEnabled();
    await expect(input).toHaveValue('a'.repeat(120));
  });

  test('确认后才公开：请求体严格、失败不报成功、离线重试沿用原请求且只产生一个 Issue', async ({ page }) => {
    const state = await installApi(page, { user: author });
    state.offlineQuestionPosts = 1;
    await openTopic(page, askTopic);

    const title = '离线重试会用到同一个请求吗';
    await page.getByLabel(ASK_LABEL).fill(title);
    await page.getByRole('button', { name: '预览公开内容' }).click();
    expect(state.questionPosts).toEqual([]);

    await page.getByRole('button', { name: '确认公开提问' }).click();

    const alert = page.getByRole('alert');
    await expect(alert).toContainText('尚未确认提交结果');
    await expect(page.getByRole('heading', { name: '问题已公开' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: '确认公开内容' })).toBeVisible();
    await expect(page.getByRole('button', { name: '重试原请求' })).toBeVisible();
    expect(state.questionPosts).toHaveLength(1);
    expect(state.questions.scion.some((item) => item.title === title)).toBe(false);

    await page.getByRole('button', { name: '重试原请求' }).click();
    await expect(page.getByRole('heading', { name: '问题已公开' })).toBeVisible();

    expect(state.questionPosts).toHaveLength(2);
    const [first, second] = state.questionPosts;
    expect(first.body).toEqual({ title, confirmPublic: true, requestId: expect.any(String) });
    expect(second.body).toEqual(first.body);
    expect(state.rejected).toEqual([]);

    const list = page.getByRole('region', { name: '大家在问' });
    await expect(list.getByRole('link', { name: title })).toHaveCount(1);
    expect(state.questions.scion.filter((item) => item.title === title)).toHaveLength(1);
  });

  test('上游报错同样不报成功，重试后可成功公开', async ({ page }) => {
    const state = await installApi(page, { user: author });
    state.errorQuestionPosts = 1;
    await openTopic(page, askTopic);

    const title = '上游报错时不要假装成功';
    await page.getByLabel(ASK_LABEL).fill(title);
    await page.getByRole('button', { name: '预览公开内容' }).click();
    await page.getByRole('button', { name: '确认公开提问' }).click();

    await expect(page.getByRole('alert')).toContainText('尚未确认提交结果');
    await expect(page.getByRole('heading', { name: '问题已公开' })).toHaveCount(0);

    await page.getByRole('button', { name: '重试原请求' }).click();
    await expect(page.getByRole('heading', { name: '问题已公开' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: '问题已公开' }).getByRole('link', { name: /#120/ }),
    ).toBeVisible();
    expect(state.questionPosts).toHaveLength(2);
    expect(state.questionPosts[1].body.requestId).toBe(state.questionPosts[0].body.requestId);
  });

  test('响应丢失后按原请求重放，幂等不产生第二个 Issue', async ({ page }) => {
    const state = await installApi(page, { user: author });
    state.lostResponseQuestionPosts = 1;
    await openTopic(page, askTopic);

    const title = '响应丢了也不能重复创建';
    await page.getByLabel(ASK_LABEL).fill(title);
    await page.getByRole('button', { name: '预览公开内容' }).click();
    await page.getByRole('button', { name: '确认公开提问' }).click();

    await expect(page.getByRole('alert')).toContainText('尚未确认提交结果');
    await expect(page.getByRole('heading', { name: '问题已公开' })).toHaveCount(0);
    expect(state.questions.scion.filter((item) => item.title === title)).toHaveLength(1);

    await page.getByRole('button', { name: '重试原请求' }).click();
    await expect(page.getByRole('heading', { name: '问题已公开' })).toBeVisible();

    expect(state.questionPosts).toHaveLength(2);
    expect(state.questionPosts[1].body.requestId).toBe(state.questionPosts[0].body.requestId);
    expect(state.questions.scion.filter((item) => item.title === title)).toHaveLength(1);
    await expect(
      page.getByRole('region', { name: '大家在问' }).getByRole('link', { name: title }),
    ).toHaveCount(1);
  });

  test('编辑标题后必须换新的请求 ID，并产生新的 Issue', async ({ page }) => {
    const state = await installApi(page, { user: author });
    state.errorQuestionPosts = 1;
    await openTopic(page, askTopic);

    const firstTitle = '第一版标题';
    await page.getByLabel(ASK_LABEL).fill(firstTitle);
    await page.getByRole('button', { name: '预览公开内容' }).click();
    await page.getByRole('button', { name: '确认公开提问' }).click();
    await expect(page.getByRole('alert')).toContainText('尚未确认提交结果');

    await page.getByRole('button', { name: '返回修改' }).click();
    const input = page.getByLabel(ASK_LABEL);
    await expect(input).toHaveValue(firstTitle);
    const secondTitle = '改过的第二版标题';
    await input.fill(secondTitle);
    await page.getByRole('button', { name: '预览公开内容' }).click();
    await page.getByRole('button', { name: '确认公开提问' }).click();
    await expect(page.getByRole('heading', { name: '问题已公开' })).toBeVisible();

    expect(state.questionPosts).toHaveLength(2);
    expect(state.questionPosts[0].body.title).toBe(firstTitle);
    expect(state.questionPosts[1].body.title).toBe(secondTitle);
    expect(state.questionPosts[1].body.requestId).not.toBe(state.questionPosts[0].body.requestId);
    expect(state.questions.scion.some((item) => item.title === firstTitle)).toBe(false);
    expect(state.questions.scion.filter((item) => item.title === secondTitle)).toHaveLength(1);
  });

  test('公开成功后可以继续提问，且回执指向真实 Issue', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, askTopic);

    await page.getByLabel(ASK_LABEL).fill('第一条公开问题');
    await page.getByRole('button', { name: '预览公开内容' }).click();
    await page.getByRole('button', { name: '确认公开提问' }).click();

    const receipt = page.getByRole('region', { name: '问题已公开' });
    await expect(receipt.getByRole('link', { name: /#120/ })).toHaveAttribute(
      'href',
      'https://scion.opencsg.com/example/scion-knowledge/issues/120',
    );

    await receipt.getByRole('button', { name: '再提一个问题' }).click();
    await expect(page.getByRole('region', { name: '请社区补充' })).toBeVisible();
    await expect(page.getByLabel(ASK_LABEL)).toHaveValue('');
    expect(state.questionPosts).toHaveLength(1);
  });

  test('未登录：只读阅读，登录入口带回跳路径，不发任何写请求', async ({ page }) => {
    const state = await installApi(page, { user: null });
    await openTopic(page, askTopic);

    await expect(page.getByRole('link', { name: /#41/ })).toBeVisible();
    await expect(page.getByLabel(ASK_LABEL)).toHaveCount(0);
    const login = page.getByRole('link', { name: /登录后向社区提问/ });
    await expect(login).toHaveAttribute('href', '/auth/login?from=%2Flabs%2Ftopics%2Fscion');

    await login.click();
    await expect(page).toHaveURL(/\/auth\/login\?from=%2Flabs%2Ftopics%2Fscion$/);
    expect(state.questionPosts).toEqual([]);
  });

  test('只读话题：不出现提问控件，也不需要登录入口', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, readOnlyTopic);

    await expect(page.getByRole('link', { name: /#3/ })).toBeVisible();
    await expect(page.getByText('这个话题暂时只开放阅读。')).toBeVisible();
    await expect(page.getByLabel(ASK_LABEL)).toHaveCount(0);
    await expect(page.getByRole('link', { name: /登录后向社区提问/ })).toHaveCount(0);
    expect(state.questionPosts).toEqual([]);
  });

  test('话题不存在时回到目录，不发提问请求', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await page.goto('/labs/topics/not-configured');

    const back = page.getByRole('link', { name: '没有找到这个话题，返回话题目录' });
    await expect(back).toBeVisible();
    await back.click();
    await expect(page.getByRole('heading', { level: 1, name: 'AI 话题' })).toBeVisible();
    expect(state.questionPosts).toEqual([]);
  });

  test('目录加载失败时给出明确重试，不显示假内容', async ({ page }) => {
    const state = await installApi(page, { user: author });
    state.failTopicList = 1;
    await page.goto('/labs/topics');

    await expect(page.getByRole('button', { name: '话题加载失败，重试' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'AI 话题' })).toHaveCount(0);

    await page.getByRole('button', { name: '话题加载失败，重试' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'AI 话题' })).toBeVisible();
  });

  test('讨论读取失败时不展示提问控件，重新加载后恢复', async ({ page }) => {
    const state = await installApi(page, { user: author });
    state.failQuestionList = 1;
    await openTopic(page, askTopic);

    await expect(page.getByRole('button', { name: '话题暂不可用，重新加载' })).toBeVisible();
    await expect(page.getByLabel(ASK_LABEL)).toHaveCount(0);
    await expect(page.getByRole('button', { name: '预览公开内容' })).toHaveCount(0);

    await page.getByRole('button', { name: '话题暂不可用，重新加载' }).click();
    await expect(page.getByRole('link', { name: /#41/ })).toBeVisible();
    await expect(page.getByLabel(ASK_LABEL)).toBeVisible();
    expect(state.questionPosts).toEqual([]);
  });

  test('切换话题后草稿不残留', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, askTopic);

    await page.getByLabel(ASK_LABEL).fill('写在 Scion 话题里的草稿');
    await page.getByRole('link', { name: '← 全部 AI 话题' }).click();
    await page.getByRole('link', { name: /Agent 实践/ }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Agent 实践' })).toBeVisible();
    await expect(page.getByLabel(ASK_LABEL)).toHaveValue('');
    expect(state.questionPosts).toEqual([]);
  });

  test('键盘：Tab 到预览与确认，全程不依赖鼠标', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, askTopic);

    const input = page.getByLabel(ASK_LABEL);
    await input.focus();
    await page.keyboard.type('键盘用户如何完成一次公开提问');

    const previewButton = page.getByRole('button', { name: '预览公开内容' });
    await tabUntilFocused(page, previewButton);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name: '确认公开内容' })).toBeVisible();
    expect(state.questionPosts).toEqual([]);

    // 预览后原按钮卸载、焦点回到文档开头，键盘用户需要重新 Tab 才能到确认按钮。
    // 这里只断言「键盘可达」；焦点是否被还原由产品侧另行处理（见交付说明）。
    const confirmButton = page.getByRole('button', { name: '确认公开提问' });
    await tabUntilFocused(page, confirmButton);
    await page.keyboard.press('Enter');

    await expect(page.getByRole('heading', { name: '问题已公开' })).toBeVisible();
    expect(state.questionPosts).toHaveLength(1);
    expect(state.questionPosts[0].body.title).toBe('键盘用户如何完成一次公开提问');
  });

  test('隔离：提问流程无外网请求、无真实后端调用、无契约外字段、不碰作品接口', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, askTopic);

    await page.getByLabel(ASK_LABEL).fill('隔离校验用的问题');
    await page.getByRole('button', { name: '预览公开内容' }).click();
    await page.getByRole('button', { name: '确认公开提问' }).click();
    await expect(page.getByRole('heading', { name: '问题已公开' })).toBeVisible();

    expect(state.externalCalls, '话题页发起了外网请求').toEqual([]);
    expect(state.unexpectedTopicCalls, '出现了本 mock 未覆盖的 topics 端点').toEqual([]);
    expect(state.rejected, '客户端发送了契约外字段').toEqual([]);
    expect(state.worksCalls, 'allowWorks=false 的话题不应调用作品接口').toEqual([]);
    expect(state.apiCalls).toContain(`GET ${TOPICS_BASE}`);
    expect(state.apiCalls).toContain(`POST ${TOPICS_BASE}/scion/questions`);
  });
});

// ════════════════════════════════════════════════════════════════════════════
// 作品
// ════════════════════════════════════════════════════════════════════════════
test.describe('AI 话题 · 作品', () => {
  test('allowWorks=false 的话题不开放作品区', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, askTopic);

    await expect(page.getByRole('region', { name: '社区共创作品' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '投稿新作品' })).toHaveCount(0);
    expect(state.worksCalls).toEqual([]);
  });

  test('公开阅读：两作者同题共存、独立分享无 Issue、纯文本原样展示、翻页', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, worksTopic);

    const works = page.getByRole('region', { name: '社区共创作品' });
    const list = works.getByRole('list', { name: '已发布作品列表' });
    await expect(list.getByRole('button', { name: /一页看懂并行编辑/ })).toBeVisible();
    await expect(list.getByRole('button', { name: /另一位作者的同题讲解/ })).toBeVisible();
    await expect(list.getByRole('button', { name: /一页看懂并行编辑/ })).toContainText('小雨');
    await expect(list.getByRole('button', { name: /另一位作者的同题讲解/ })).toContainText('阿树');

    // 默认选中第一部；该作品未关联问题 → 明确说明是独立分享，不创建 Issue。
    const active = works.getByRole('article', { name: '一页看懂并行编辑' });
    await expect(active).toContainText('独立分享作品（未关联 Scion 问题）');
    await expect(active).toContainText('署名：小雨');

    const reader = works.getByRole('region', { name: '阅读《一页看懂并行编辑》' });
    await expect(reader.getByText('第 1 / 2 页')).toBeVisible();
    await expect(reader.getByRole('heading', { name: '第一步：先拉取分支' })).toBeVisible();
    await expect(reader.getByRole('button', { name: '上一页' })).toBeDisabled();
    await expect(reader.getByRole('button', { name: '下一页' })).toBeEnabled();

    await reader.getByRole('button', { name: '下一页' }).click();
    await expect(reader.getByText('第 2 / 2 页')).toBeVisible();
    await expect(reader.getByRole('heading', { name: '第二步：解决冲突' })).toBeVisible();
    await expect(reader.getByRole('button', { name: '下一页' })).toBeDisabled();
    // 纯文本：HTML 标签按原样显示，不生成真实元素。
    await expect(reader.getByText('<b>这里不会加粗</b>，只按纯文本原样展示。')).toBeVisible();
    await expect(reader.locator('b')).toHaveCount(0);

    await reader.getByRole('button', { name: '上一页' }).click();
    await expect(reader.getByText('第 1 / 2 页')).toBeVisible();

    // 切到另一位作者的同题作品：两部作品共存，互不覆盖。
    await list.getByRole('button', { name: /另一位作者的同题讲解/ }).click();
    const second = works.getByRole('article', { name: '另一位作者的同题讲解' });
    await expect(second).toContainText('署名：阿树');
    await expect(second).toContainText('暂不开放改编');
    await expect(second.getByRole('link', { name: /#41/ })).toHaveAttribute(
      'href',
      'https://scion.opencsg.com/example/studio-knowledge/issues/41',
    );
    await expect(works.getByRole('region', { name: '阅读《另一位作者的同题讲解》' })).toBeVisible();

    expect(state.questionPosts, '阅读作品不应创建 Issue').toEqual([]);
    expect(state.unexpectedTopicCalls).toEqual([]);
  });

  test('键盘：方向键在作品阅读器内翻页', async ({ page }) => {
    await installApi(page, { user: author });
    await openTopic(page, worksTopic);

    const reader = page.getByRole('region', { name: '阅读《一页看懂并行编辑》' });
    await reader.focus();
    await page.keyboard.press('ArrowRight');
    await expect(reader.getByText('第 2 / 2 页')).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(reader.getByText('第 1 / 2 页')).toBeVisible();
  });

  test('未登录：作品公开可读，投稿与反馈都要登录，不请求 mine / review', async ({ page }) => {
    const state = await installApi(page, { user: null });
    await openTopic(page, worksTopic);

    const works = page.getByRole('region', { name: '社区共创作品' });
    await expect(works.getByRole('list', { name: '已发布作品列表' })).toBeVisible();
    await expect(works.getByRole('button', { name: '投稿新作品' })).toHaveCount(0);
    await expect(works.getByRole('link', { name: /登录后投稿或改编作品/ })).toHaveAttribute(
      'href',
      '/auth/login?from=%2Flabs%2Ftopics%2Fstudio',
    );
    await expect(works.getByRole('link', { name: /登录后可标记「有帮助」/ })).toBeVisible();
    await expect(works.getByRole('link', { name: /登录后基于此版本改编/ })).toBeVisible();
    await expect(works.getByRole('region', { name: /我的投稿/ })).toHaveCount(0);

    expect(state.worksCalls).toContain(`GET ${TOPICS_BASE}/studio/works`);
    expect(state.worksCalls.filter(call => call.includes('/mine'))).toEqual([]);
    expect(state.worksCalls.filter(call => call.includes('/review'))).toEqual([]);
    expect(state.workPosts).toEqual([]);
    expect(state.helpPosts).toEqual([]);
  });

  test('只开放作品的话题：可读作品但不能提问', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, worksOnlyTopic);

    await expect(page.getByText('这个话题暂时只开放阅读。')).toBeVisible();
    await expect(page.getByLabel(ASK_LABEL)).toHaveCount(0);
    await expect(page.getByRole('region', { name: '社区共创作品' })).toBeVisible();
    await expect(page.getByRole('article', { name: '展廊里的独立作品' })).toContainText(
      '独立分享作品（未关联 Scion 问题）',
    );
    expect(state.questionPosts).toEqual([]);
  });

  test('作品列表加载失败时给出明确重试，不展示假作品', async ({ page }) => {
    const state = await installApi(page, { user: author });
    state.failWorksList = 1;
    await openTopic(page, worksTopic);

    await expect(page.getByRole('button', { name: '作品加载失败，重试' })).toBeVisible();
    await expect(page.getByRole('list', { name: '已发布作品列表' })).toHaveCount(0);

    await page.getByRole('button', { name: '作品加载失败，重试' }).click();
    await expect(page.getByRole('list', { name: '已发布作品列表' })).toBeVisible();
  });

  test('投稿：预览不发请求、未勾选确认不能提交、失败不报成功、重试沿用原请求', async ({ page }) => {
    const state = await installApi(page, { user: author });
    state.offlineWorkPosts = 1;
    await openTopic(page, worksTopic);

    await page.getByRole('button', { name: '投稿新作品' }).click();
    const composer = page.getByRole('region', { name: '投稿新作品' });
    await expect(composer).toContainText('不会自动创建 Scion 问题（Issue）');

    await fillWorkDraft(page, '离线重试的投稿', '小雨', [
      { heading: '第一页', text: '先写第一页。' },
      { heading: '第二页', text: '再写第二页。' },
    ]);
    await composer.getByRole('button', { name: '预览投稿内容' }).click();

    const preview = page.getByRole('region', { name: '预览投稿并确认公开' });
    await expect(preview).toContainText('不关联问题，作为独立作品自由分享（不会创建 Issue）。');
    await expect(preview.getByRole('region', { name: '投稿内容场景预览' })).toBeVisible();
    const confirm = preview.getByRole('button', { name: '确认公开投稿' });
    await expect(confirm).toBeDisabled();
    expect(state.workPosts).toEqual([]);

    await preview.getByLabel('我已核对以上预览内容，确认公开投稿').check();
    await expect(confirm).toBeEnabled();
    await confirm.click();

    await expect(preview.getByRole('alert')).toContainText('未能确认提交结果，你的草稿已保留。');
    await expect(page.getByRole('region', { name: '投稿回执' })).toHaveCount(0);
    expect(state.workPosts).toHaveLength(1);

    await preview.getByRole('button', { name: '重试原请求' }).click();
    const receipt = page.getByRole('region', { name: '投稿回执' });
    await expect(receipt).toBeVisible();
    await expect(receipt).toContainText('待审核');
    await expect(receipt).toContainText('版本 v1');
    await expect(receipt).toContainText('未关联问题（独立分享）');

    expect(state.workPosts).toHaveLength(2);
    const [first, second] = state.workPosts;
    expect(second.body).toEqual(first.body);
    expect(first.body).toMatchObject({
      baseVersion: 0,
      title: '离线重试的投稿',
      byline: '小雨',
      allowRemix: true,
      questionNumbers: [],
      confirmPublic: true,
    });
    expect(UUID_PATTERN.test(String(first.body.workId))).toBe(true);
    expect(UUID_PATTERN.test(String(first.body.requestId))).toBe(true);
    expect(first.body.scenes).toEqual([
      { heading: '第一页', text: '先写第一页。' },
      { heading: '第二页', text: '再写第二页。' },
    ]);
    expect(state.rejected).toEqual([]);
    expect(state.questionPosts, '投稿不应创建 Issue').toEqual([]);
  });

  test('投稿校验：缺标题或缺场景时在本地拦截，不发请求', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, worksTopic);

    await page.getByRole('button', { name: '投稿新作品' }).click();
    const composer = page.getByRole('region', { name: '投稿新作品' });
    await composer.getByRole('button', { name: '预览投稿内容' }).click();
    await expect(composer.getByRole('alert')).toContainText('请填写 1–120 字的作品标题。');

    await page.getByLabel('作品标题').fill('只有标题没有场景');
    await composer.getByRole('button', { name: '预览投稿内容' }).click();
    await expect(composer.getByRole('alert')).toContainText('请至少填写 1 页完整场景');
    expect(state.workPosts).toEqual([]);
  });

  test('失败后返回修改保留草稿，编辑后换新的请求 ID', async ({ page }) => {
    const state = await installApi(page, { user: author });
    state.errorWorkPosts = 1;
    await openTopic(page, worksTopic);

    await page.getByRole('button', { name: '投稿新作品' }).click();
    await fillWorkDraft(page, '第一版作品', '小雨', [{ heading: '草稿页', text: '草稿内容。' }]);
    await page.getByRole('button', { name: '预览投稿内容' }).click();
    await page.getByLabel('我已核对以上预览内容，确认公开投稿').check();
    await page.getByRole('button', { name: '确认公开投稿' }).click();
    await expect(page.getByRole('alert')).toContainText('未能确认提交结果');

    await page.getByRole('button', { name: '返回修改' }).click();
    await expect(page.getByLabel('作品标题')).toHaveValue('第一版作品');
    await expect(page.getByLabel('场景正文（第 1 页）')).toHaveValue('草稿内容。');

    await page.getByLabel('作品标题').fill('第二版作品');
    await page.getByRole('button', { name: '预览投稿内容' }).click();
    await page.getByLabel('我已核对以上预览内容，确认公开投稿').check();
    await page.getByRole('button', { name: '确认公开投稿' }).click();
    await expect(page.getByRole('region', { name: '投稿回执' })).toBeVisible();

    expect(state.workPosts).toHaveLength(2);
    expect(state.workPosts[0].body.title).toBe('第一版作品');
    expect(state.workPosts[1].body.title).toBe('第二版作品');
    expect(state.workPosts[1].body.requestId).not.toBe(state.workPosts[0].body.requestId);
    expect(state.workPosts[1].body.workId).toBe(state.workPosts[0].body.workId);
  });

  test('响应丢失后重放同一请求 ID，幂等不产生第二个版本', async ({ page }) => {
    const state = await installApi(page, { user: author });
    state.lostResponseWorkPosts = 1;
    await openTopic(page, worksTopic);

    await page.getByRole('button', { name: '投稿新作品' }).click();
    await fillWorkDraft(page, '响应丢失的投稿', '小雨', [{ heading: '唯一一页', text: '只应有一个版本。' }]);
    await page.getByRole('button', { name: '预览投稿内容' }).click();
    await page.getByLabel('我已核对以上预览内容，确认公开投稿').check();
    await page.getByRole('button', { name: '确认公开投稿' }).click();
    await expect(page.getByRole('alert')).toContainText('未能确认提交结果');

    const workId = String(state.workPosts[0].body.workId);
    expect(state.works.filter(w => w.workId === workId)).toHaveLength(1);

    await page.getByRole('button', { name: '重试原请求' }).click();
    await expect(page.getByRole('region', { name: '投稿回执' })).toContainText('版本 v1');
    expect(state.workPosts[1].body.requestId).toBe(state.workPosts[0].body.requestId);
    expect(state.works.filter(w => w.workId === workId)).toHaveLength(1);
  });

  test('修订：沿用作品 ID 与来源，baseVersion 为当前版本', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, worksTopic);

    const mine = page.getByRole('region', { name: /我的投稿/ });
    const returnedCard = mine.locator('article').filter({ hasText: '被退回的草稿作品' });
    await expect(returnedCard.getByRole('heading', { name: /被退回的草稿作品/ })).toBeVisible();
    await expect(returnedCard.getByText('已退回')).toBeVisible();
    await expect(returnedCard.getByRole('note')).toContainText('请补充第二页的结论。');

    await returnedCard.getByRole('button', { name: '继续修改' }).click();
    const composer = page.getByRole('region', { name: '继续修改作品（基于 v1）' });
    await expect(composer.getByLabel('作品标题')).toHaveValue('被退回的草稿作品');
    await expect(composer.getByRole('note')).toContainText('管理员退回意见');

    await composer.getByLabel('场景正文（第 1 页）').fill('补上结论后的正文。');
    await composer.getByRole('button', { name: '预览投稿内容' }).click();
    await page.getByLabel('我已核对以上预览内容，确认公开投稿').check();
    await page.getByRole('button', { name: '确认公开投稿' }).click();
    await expect(page.getByRole('region', { name: '投稿回执' })).toContainText('版本 v2');

    expect(state.workPosts).toHaveLength(1);
    expect(state.workPosts[0].body.workId).toBe('33333333-3333-4333-8333-333333333333');
    expect(state.workPosts[0].body.baseVersion).toBe(1);
  });

  test('版本冲突（409）保留草稿，并可同步到最新基准版本', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, worksTopic);

    await page.getByRole('button', { name: '投稿新作品' }).click();
    await fillWorkDraft(page, '冲突中的投稿', '小雨', [{ heading: '冲突页', text: '基准版本已过期。' }]);
    await page.getByRole('button', { name: '预览投稿内容' }).click();
    await page.getByLabel('我已核对以上预览内容，确认公开投稿').check();

    // 服务端已存在 v1，客户端仍按 baseVersion 0 提交 → 409。
    state.forceConflictOnce = true;
    await page.getByRole('button', { name: '确认公开投稿' }).click();

    const alert = page.getByRole('region', { name: '预览投稿并确认公开' }).getByRole('alert');
    await expect(alert).toContainText('提交发生版本冲突（409），你的未提交草稿已保留。');
    await expect(page.getByRole('region', { name: '投稿回执' })).toHaveCount(0);
    await expect(page.getByLabel('作品标题')).toHaveCount(0);
    expect(state.workPosts[0].body.baseVersion).toBe(0);

    // 冲突后不能直接「重试原请求」，只能同步基准版本或返回修改。
    await expect(page.getByRole('button', { name: '重试原请求' })).toHaveCount(0);

    const sync = alert.getByRole('button', { name: '同步基准版本至 v1（保留草稿）' });
    await expect(sync).toBeVisible();
    await sync.click();
    // 草稿内容原样保留，基准版本同步到 v1。
    await expect(page.getByRole('region', { name: '投稿新作品' })).toBeVisible();
    await expect(page.getByLabel('作品标题')).toHaveValue('冲突中的投稿');
    await expect(page.getByLabel('场景正文（第 1 页）')).toHaveValue('基准版本已过期。');
  });

  test('改编：保留来源作品 ID 与精确版本，作品 ID 重新生成', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, worksTopic);

    await page.getByRole('button', { name: '基于此版本改编' }).click();
    const composer = page.getByRole('region', { name: '基于已发布版本改编作品' });
    await expect(composer).toContainText('改编来源：小雨');
    await expect(page.getByLabel('作品标题')).toHaveValue('一页看懂并行编辑（改编）');

    await composer.getByLabel('场景正文（第 1 页）').fill('改编后的第一页正文。');
    await composer.getByRole('button', { name: '预览投稿内容' }).click();
    const preview = page.getByRole('region', { name: '预览投稿并确认公开' });
    await expect(preview).toContainText('保留署名来源：改编自 小雨（v2）');
    await preview.getByLabel('我已核对以上预览内容，确认公开投稿').check();
    await preview.getByRole('button', { name: '确认公开投稿' }).click();
    await expect(page.getByRole('region', { name: '投稿回执' })).toBeVisible();

    expect(state.workPosts).toHaveLength(1);
    const body = state.workPosts[0].body;
    expect(body.derivedFrom).toEqual({
      topicKey: 'studio',
      workId: '11111111-1111-4111-8111-111111111111',
      version: 2,
    });
    expect(body.baseVersion).toBe(0);
    expect(body.workId).not.toBe('11111111-1111-4111-8111-111111111111');
  });

  test('有帮助反馈：仅本人反馈，不关题，失败有明确提示', async ({ page }) => {
    const state = await installApi(page, { user: author });
    state.failHelpPosts = 1;
    await openTopic(page, worksTopic);

    const active = page.getByRole('article', { name: '一页看懂并行编辑' });
    await expect(active).toContainText('仅记录你的个人反馈，不会关闭关联问题');
    const helpful = active.getByRole('button', { name: '有帮助', exact: true });
    await expect(helpful).toHaveAttribute('aria-pressed', 'false');

    await helpful.click();
    await expect(active.getByRole('alert')).toContainText('反馈暂不可用');
    await expect(active.getByRole('button', { name: '有帮助', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    await active.getByRole('button', { name: '有帮助', exact: true }).click();
    await expect(active.getByRole('button', { name: '已标记有帮助', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await active.getByRole('button', { name: '已标记有帮助', exact: true }).click();
    await expect(active.getByRole('button', { name: '有帮助', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    expect(state.helpPosts).toHaveLength(3);
    expect(state.helpPosts[0].body).toEqual({ version: 2, helpful: true });
    expect(state.helpPosts[1].body).toEqual({ version: 2, helpful: true });
    expect(state.helpPosts[2].body).toEqual({ version: 2, helpful: false });
    expect(state.helpPosts.every(post => post.userId === author.id)).toBe(true);
    // 不关题：没有任何提问写请求，讨论状态不变。
    expect(state.questionPosts).toEqual([]);
    expect(state.questions.studio.find(q => q.number === 41)?.state).toBe('open');
  });

  test('我的投稿只显示本人作品的最新版本', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, worksTopic);

    const mine = page.getByRole('region', { name: /我的投稿/ });
    await expect(mine.getByRole('heading', { name: /一页看懂并行编辑/ })).toBeVisible();
    await expect(mine.getByRole('heading', { name: /被退回的草稿作品/ })).toBeVisible();
    await expect(mine.getByRole('heading', { name: /另一位作者的同题讲解/ })).toHaveCount(0);
    await expect(mine.getByRole('heading', { name: /待审核的他人作品/ })).toHaveCount(0);

    // 公开列表里两部作品都在，mine 只回本人。
    await expect(
      page.getByRole('list', { name: '已发布作品列表' }).getByRole('button'),
    ).toHaveCount(2);
    expect(state.worksCalls).toContain(`GET ${TOPICS_BASE}/studio/works/mine`);
  });

  test('管理员审核：退回必写原因、批准后公开、失败可重试、不能自审', async ({ page }) => {
    const state = await installApi(page, { user: admin });
    await openTopic(page, worksTopic);

    await page.getByRole('button', { name: '管理员审核入口' }).click();
    const panel = page.getByRole('region', { name: '共创话题 · 作品审核台' });
    await expect(panel).toContainText('退回时必须填写原因，且不能审核自己提交的作品');
    await expect(panel.getByRole('heading', { name: '待审核的他人作品' })).toBeVisible();
    await expect(panel.getByRole('heading', { name: '发布失败可重试的作品' })).toBeVisible();

    // 退回不写原因：本地拦截，不发请求。
    const pendingCard = panel.locator('article').filter({ hasText: '待审核的他人作品' });
    await pendingCard.getByRole('button', { name: '退回修改' }).click();
    await expect(pendingCard.getByRole('alert')).toContainText('退回作品必须填写原因');
    expect(state.reviewPosts).toEqual([]);

    await pendingCard.getByLabel('审核意见（退回时必填）').fill('请补充第二页结论。');
    await pendingCard.getByRole('button', { name: '退回修改' }).click();
    await expect(panel.getByRole('status').first()).toContainText('已退回《待审核的他人作品》v1');
    expect(state.reviewPosts).toHaveLength(1);
    expect(state.reviewPosts[0].body).toEqual({
      version: 1,
      decision: 'return',
      note: '请补充第二页结论。',
    });
    await expect(panel.getByRole('heading', { name: '待审核的他人作品' })).toHaveCount(0);

    // 发布失败的作品提供「重试发布」，再次失败时明确告知并留在队列。
    state.publishOutcome = 'failed';
    const failedCard = panel.locator('article').filter({ hasText: '发布失败可重试的作品' });
    await failedCard.getByRole('button', { name: '重试发布' }).click();
    await expect(failedCard.getByText(/未能完成发布/)).toBeVisible();
    await expect(panel.getByRole('heading', { name: '发布失败可重试的作品' })).toBeVisible();

    // 批准发布后作品进入公开列表。
    state.publishOutcome = 'published';
    const selfCard = panel.locator('article').filter({ hasText: '管理员自己的待审作品' });
    await expect(selfCard.getByRole('note')).toContainText('不能审核自己提交的作品');
    await expect(selfCard.getByRole('button', { name: '批准发布' })).toHaveCount(0);
    await expect(selfCard.getByRole('button', { name: '退回修改' })).toHaveCount(0);

    await panel.getByRole('button', { name: '← 返回话题页' }).click();
    await expect(
      page.getByRole('list', { name: '已发布作品列表' }).getByRole('button', { name: /发布失败可重试的作品/ }),
    ).toHaveCount(0);
    expect(state.rejected).toEqual([]);
  });

  test('审核批准后作品出现在公开列表，普通用户可读', async ({ page }) => {
    const state = await installApi(page, { user: admin });
    await openTopic(page, worksTopic);
    await page.getByRole('button', { name: '管理员审核入口' }).click();

    const panel = page.getByRole('region', { name: '共创话题 · 作品审核台' });
    const card = panel.locator('article').filter({ hasText: '待审核的他人作品' });
    await card.getByRole('button', { name: '批准发布' }).click();
    // 批准后该卡片会离开审核队列，因此断言审核台顶部的结果提示。
    await expect(panel.getByRole('status').first()).toContainText('已发布《待审核的他人作品》v1');
    await expect(panel.getByRole('heading', { name: '待审核的他人作品' })).toHaveCount(0);

    await page.getByRole('button', { name: '← 返回话题页' }).click();
    await expect(
      page.getByRole('list', { name: '已发布作品列表' }).getByRole('button', { name: /待审核的他人作品/ }),
    ).toBeVisible();
    expect(state.reviewPosts[0].body).toEqual({ version: 1, decision: 'publish', note: '' });
  });

  test('权限隔离：学生访问审核视图被拒绝，且不请求审核队列', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await page.goto(`/labs/topics/${worksTopic.key}?view=review`);

    await expect(page.getByRole('alert')).toContainText('权限不足');
    await expect(page.getByText('仅管理员可访问作品审核台。')).toBeVisible();
    await expect(page.getByRole('button', { name: '批准发布' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '退回修改' })).toHaveCount(0);
    expect(state.worksCalls.filter(call => call.includes('/works/review'))).toEqual([]);
    expect(state.reviewPosts).toEqual([]);
  });

  test('权限隔离：游客访问审核视图被拒绝，并给出管理员登录入口', async ({ page }) => {
    const state = await installApi(page, { user: null });
    await page.goto(`/labs/topics/${worksTopic.key}?view=review`);

    await expect(page.getByRole('alert')).toContainText('权限不足');
    await expect(page.getByRole('link', { name: /使用管理员账号登录/ })).toHaveAttribute(
      'href',
      '/auth/login?from=%2Flabs%2Ftopics%2Fstudio%3Fview%3Dreview',
    );
    expect(state.worksCalls.filter(call => call.includes('/works/review'))).toEqual([]);
    expect(state.reviewPosts).toEqual([]);
  });

  test('隔离：作品流程无外网请求、无真实后端调用、无契约外字段', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, worksTopic);

    await page.getByRole('button', { name: '投稿新作品' }).click();
    await fillWorkDraft(page, '隔离校验作品', '小雨', [{ heading: '隔离页', text: '只走本地 mock。' }]);
    await page.getByRole('button', { name: '预览投稿内容' }).click();
    await page.getByLabel('我已核对以上预览内容，确认公开投稿').check();
    await page.getByRole('button', { name: '确认公开投稿' }).click();
    await expect(page.getByRole('region', { name: '投稿回执' })).toBeVisible();

    expect(state.externalCalls, '作品页发起了外网请求').toEqual([]);
    expect(state.unexpectedTopicCalls, '出现了本 mock 未覆盖的 topics 端点').toEqual([]);
    expect(state.rejected, '客户端发送了契约外字段').toEqual([]);
    expect(state.questionPosts, '作品流程不应创建 Issue').toEqual([]);
    expect(state.apiCalls).toContain(`POST ${TOPICS_BASE}/studio/works`);
  });

  test('有帮助反馈：刷新后从 GET /works/help 重读，标记与撤回同步、失败不改状态', async ({ page }) => {
    const state = await installApi(page, { user: author });

    const initial = helpGetResponse(page, worksTopic.key);
    await openTopic(page, worksTopic);
    expect(await (await initial).json(), '初始没有任何标记').toEqual([]);

    const active = () => page.getByRole('article', { name: '一页看懂并行编辑' });
    await expect(active().getByRole('button', { name: '有帮助', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    // 失败的反馈不得改变服务端状态：刷新重读仍然是空的。
    state.failHelpPosts = 1;
    await active().getByRole('button', { name: '有帮助', exact: true }).click();
    await expect(active().getByRole('alert')).toContainText('反馈暂不可用');

    const afterFailure = helpGetResponse(page, worksTopic.key);
    await page.reload();
    expect(await (await afterFailure).json(), '失败的反馈不应留下标记').toEqual([]);
    await expect(active().getByRole('button', { name: '有帮助', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    // 成功标记 → 刷新后仍是「已标记有帮助」，GET 只回 workId / version。
    await active().getByRole('button', { name: '有帮助', exact: true }).click();
    await expect(active().getByRole('button', { name: '已标记有帮助', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const afterMark = helpGetResponse(page, worksTopic.key);
    await page.reload();
    expect(await (await afterMark).json()).toEqual([
      { workId: '11111111-1111-4111-8111-111111111111', version: 2 },
    ]);
    await expect(active().getByRole('button', { name: '已标记有帮助', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // 撤回同样同步：刷新后回到未标记，GET 不再包含该版本。
    await active().getByRole('button', { name: '已标记有帮助', exact: true }).click();
    await expect(active().getByRole('button', { name: '有帮助', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    const afterUnmark = helpGetResponse(page, worksTopic.key);
    await page.reload();
    expect(await (await afterUnmark).json()).toEqual([]);
    await expect(active().getByRole('button', { name: '有帮助', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    // 三次反馈：失败 → 成功标记 → 成功撤回，只有后两次改写状态。
    expect(state.helpPosts.map(post => post.ok)).toEqual([false, true, true]);
    expect(state.helpPosts.map(post => post.body.helpful)).toEqual([true, true, false]);
    expect(state.unexpectedTopicCalls, '出现了本 mock 未覆盖的 topics 端点').toEqual([]);
    expect(state.rejected).toEqual([]);
    expect(state.questionPosts, '有帮助反馈不应创建 Issue').toEqual([]);
  });

  test('有帮助读取：游客不请求 GET /works/help，直连返回 401', async ({ page }) => {
    const state = await installApi(page, { user: null });
    await openTopic(page, worksTopic);

    await expect(page.getByRole('link', { name: /登录后可标记「有帮助」/ })).toBeVisible();
    expect(state.worksCalls.filter(call => call.startsWith('GET ') && call.endsWith('/works/help'))).toEqual(
      [],
    );
    expect(state.helpPosts).toEqual([]);

    // 页面不发请求；直连该端点时 mock 按契约拒绝未登录访问。
    const status = await page.evaluate(
      async (url: string) => (await fetch(url)).status,
      `${TOPICS_BASE}/${worksTopic.key}/works/help`,
    );
    expect(status).toBe(401);
    expect(state.unexpectedTopicCalls).toEqual([]);
  });

  test('有帮助读取：allowWorks=false 的话题不请求，未知话题 404、未开放作品 403', async ({ page }) => {
    const state = await installApi(page, { user: author });
    await openTopic(page, askTopic);

    expect(state.worksCalls.filter(call => call.startsWith('GET ') && call.endsWith('/works/help'))).toEqual(
      [],
    );

    const authed = { headers: { Authorization: `Bearer ${TOKEN_PREFIX}${author.id}` } };
    const closed = await page.evaluate(
      async (input: { url: string; init: RequestInit }) => (await fetch(input.url, input.init)).status,
      { url: `${TOPICS_BASE}/${askTopic.key}/works/help`, init: authed },
    );
    expect(closed).toBe(403);

    const unknown = await page.evaluate(
      async (input: { url: string; init: RequestInit }) => (await fetch(input.url, input.init)).status,
      { url: `${TOPICS_BASE}/not-configured/works/help`, init: authed },
    );
    expect(unknown).toBe(404);
    expect(state.unexpectedTopicCalls).toEqual([]);
    expect(state.rejected).toEqual([]);
  });
});

// M1 can run from this repository alone. With OG_STUDIO_ROOT, exercise the
// local Studio UI and feed its actual browser download to the same flow.
async function explainerBytes(page: Page) {
  const fixture = await readFile(new URL('../../../packages/shared-types/fixtures/explainer-v1.json', import.meta.url));
  const example = JSON.parse(fixture.toString());
  const studioRoot = process.env.OG_STUDIO_ROOT;
  if (!studioRoot) return { example, buffer: fixture };

  const studio = await page.context().newPage();
  const assets = join(studioRoot, 'contracts/studio/assets');
  const requests: string[] = [];
  const saved: string[] = [];
  studio.on('download', d => saved.push(d.suggestedFilename()));
  await studio.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/studio-test') {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body:
        '<main></main><dialog></dialog><div id="toast"></div><button data-action="topicShelf:2">投稿</button>' });
    }
    requests.push(url.pathname);
    if (url.pathname === '/api/topics') {
      return route.fulfill({ json: [{ id: 'private-id', revision: 8, text: '仅本机的旧稿' }] });
    }
    return route.fulfill({ status: 503, json: { error: 'offline' } });
  });
  await studio.goto('/studio-test');
  for (const style of ['style', 'studio']) {
    await studio.addStyleTag({ path: join(assets, style + '.css') });
  }
  for (const script of ['icons', 'app', 'store', 'today']) {
    await studio.addScriptTag({ path: join(assets, script + '.js') });
  }
  await studio.getByText('投稿', { exact: true }).click();
  await studio.getByText('仅本机的旧稿', { exact: false }).click();
  await studio.getByRole('button', { name: '复核分享范围' }).click();
  const start = requests.length;
  await studio.getByRole('button', { name: '导出讲解' }).click();
  const dialog = studio.getByRole('dialog', { name: '导出原创讲解' });
  await expect(dialog.getByLabel('正文')).toHaveValue('仅本机的旧稿');
  await dialog.getByText('取消').click();
  await expect(dialog).toHaveCount(0);
  expect(saved).toEqual([]);
  await studio.getByRole('button', { name: '导出讲解' }).click();
  await dialog.getByLabel('讲解标题').fill(example.title);
  const body = dialog.getByLabel('正文');
  await body.fill('第一段第二段');
  await body.press('Home');
  for (let i = 0; i < 3; i++) await body.press('ArrowRight');
  await dialog.getByText('从光标处拆页').click();
  await expect(body.nth(1)).toHaveValue('第二段');
  await dialog.getByText('上移').nth(1).click();
  await expect(body.first()).toHaveValue('第二段');
  await dialog.getByRole('button', { name: '移除', exact: true }).first().click();
  await expect(body).toHaveValue('第一段');
  await dialog.getByLabel('小标题').fill(example.scenes[0].heading);
  await dialog.getByLabel('正文').fill('📚'.repeat(1001));
  await dialog.getByText('预览导出内容').click();
  await expect(dialog.getByRole('alert')).toContainText('2000');
  await expect(dialog.getByLabel('正文')).toHaveValue('📚'.repeat(1001));
  for (const [i, scene] of example.scenes.entries()) {
    if (i) await dialog.getByText('添加一页').click();
    await dialog.getByLabel('小标题').nth(i).fill(scene.heading);
    await dialog.getByLabel('正文').nth(i).fill(scene.text);
  }
  await dialog.getByText('预览导出内容').click();
  const download = studio.waitForEvent('download');
  await dialog.getByText('保存 JSON 文件').click();
  const buffer = await readFile(await (await download).path());
  expect(JSON.parse(buffer.toString())).toEqual(example);
  await dialog.getByText('取消').click();
  await studio.getByText('继续编辑').click();
  await expect(studio.getByLabel('私人草稿')).toHaveValue('仅本机的旧稿');
  expect(requests.slice(start)).toEqual([]);
  await studio.close();
  return { example, buffer };
}

test('M1 · Studio 讲解本地预览、退回修订、发布和独立读者反馈', async ({ page }) => {
  const { example, buffer } = await explainerBytes(page);
  const works: WorkRecord[] = [];
  async function visit(user: Account | null) {
    const actor = await page.context().newPage();
    const state = await installApi(actor, { works, user });
    await openTopic(actor, worksTopic);
    return { actor, state };
  }
  const { actor: writer, state } = await visit(author);
  await writer.getByRole('button', { name: '投稿新作品' }).click();
  await expect(writer.getByLabel(/#41.*讨论中/)).toBeVisible();
  await expect(writer.getByText('你还没有在这个话题下投稿作品。')).toBeVisible();
  await writer.waitForLoadState('networkidle');
  const before = state.apiCalls.length;
  await writer.getByLabel('选择讲解文件').setInputFiles({ name: 'draft.json', mimeType: 'application/json', buffer });
  const preview = writer.getByRole('dialog', { name: /本机预览/ });
  await expect(preview).toContainText(example.title);
  await preview.getByRole('button', { name: '下一页' }).click();
  await expect(preview).toContainText(example.scenes[1].text);
  expect(await writer.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await preview.getByText('导入为新稿').click();
  await expect(writer.getByLabel('公开署名')).toHaveValue('');
  await expect(writer.getByLabel(/允许他人基于/)).not.toBeChecked();
  await writer.getByRole('link', { name: /全部 AI 话题/ }).click();
  await writer.getByRole('alertdialog').getByText('取消').click();
  await expect(writer.getByLabel('作品标题')).toHaveValue(example.title);
  await writer.getByLabel('公开署名').fill('作者甲');
  await writer.getByLabel(/#41.*讨论中/).check();
  const download = writer.waitForEvent('download');
  await writer.getByText('下载讲解').click();
  const copy = await readFile(await (await download).path());
  expect(JSON.parse(copy.toString())).toEqual(example);
  expect(state.apiCalls.slice(before)).toEqual([]);

  async function submit(version: number) {
    await writer.getByText('预览投稿内容').click();
    const confirm = writer.getByRole('button', { name: '确认公开投稿' });
    await expect(confirm).toBeDisabled();
    await writer.getByLabel('我已核对以上预览内容，确认公开投稿').check();
    await confirm.click();
    await expect(writer.getByRole('region', { name: '投稿回执' })).toContainText('版本 v' + version);
  }
  await submit(1);
  expect(state.workPosts[0].body).toMatchObject({ title: example.title, scenes: example.scenes,
    byline: '作者甲', questionNumbers: [41], allowRemix: false, baseVersion: 0 });
  const { actor: guest } = await visit(null);
  await expect(guest.getByText(/还没有已发布的作品/)).toBeVisible();
  await expect(guest.getByRole('region', { name: '社区共创作品' }).getByText(example.title)).toHaveCount(0);
  await expect(guest.getByText(example.scenes[0].text)).toHaveCount(0);
  await expect(guest.getByRole('link', { name: /登录后投稿或改编/ })).toBeVisible();
  const { actor: reviewer, state: reviews } = await visit(admin);
  await reviewer.getByRole('button', { name: '管理员审核入口' }).click();
  const card = reviewer.locator('article').filter({ hasText: example.title });
  await card.getByLabel('审核意见（退回时必填）').fill('请补充反例。');
  await card.getByText('退回修改').click();
  await expect(reviewer.getByText(/已退回《.*》v1。$/)).toBeVisible();
  await writer.reload();
  await expect(writer.getByText('请补充反例。')).toBeVisible();
  await writer.getByRole('button', { name: '继续修改', exact: true }).click();
  await expect(writer.getByText('导入讲解')).toHaveCount(0);
  await writer.getByLabel('场景正文（第 3 页）').fill('反例：移除关键证据，再比较回答。');
  await submit(2);
  expect(state.workPosts[1].body.workId).toEqual(state.workPosts[0].body.workId);
  expect(state.workPosts[1].body.requestId).not.toEqual(state.workPosts[0].body.requestId);
  await reviewer.reload();
  await card.getByText('批准发布').click();
  await expect(reviewer.getByText(/已发布《.*》v2。$/)).toBeVisible();
  expect(reviews.reviewPosts.map(r => r.body.version)).toEqual([1, 2]);
  const { actor: visitor, state: feedback } = await visit(reader);
  const article = visitor.getByRole('article', { name: example.title });
  await expect(article).toBeVisible();
  await article.getByRole('button', { name: '下一页' }).click();
  await article.getByRole('button', { name: '下一页' }).click();
  await expect(article.getByText('反例：移除关键证据，再比较回答。')).toBeVisible();
  await article.getByRole('button', { name: '有帮助', exact: true }).click();
  await expect(article.getByText('已标记有帮助')).toBeVisible();
  expect(feedback.helpPosts[0]).toMatchObject({ userId: reader.id, body: { version: 2, helpful: true } });
  expect(state.questionPosts).toEqual([]);
  expect([...state.rejected, ...reviews.rejected, ...feedback.rejected]).toEqual([]);
});

// ════════════════════════════════════════════════════════════════════════════
// 回归 · 作品阅读 → 私人学习问题 → 课程工坊交接（T23 / T26）
// ════════════════════════════════════════════════════════════════════════════
/**
 * 覆盖：作品列表只拉一次；私人问题可复制；AI 课程能力关闭时不出现工坊入口；
 *       能力开启时交接只带问题本身（旧草稿不丢、问题不进 URL / history / 持久存储）；
 *       点「开始设计课程」之前零生成请求；提交被预算拒绝时只发出一次带问题的请求。
 *
 * 隔离：本用例的两条路由在 installApi 之后注册（后注册者优先），只覆盖
 *       能力开关与建课接口，其余 /api/** 仍由 installApi 应答，绝不落到真实后端；
 *       clipboard 用 init script 打桩，不申请浏览器权限；全部为合成数据。
 */
for (const enabled of [false, true]) {
  test(`linked work and learning ${enabled} · 作品阅读 → 私人问题 → 课程工坊交接`, async ({ page }) => {
    const state = await installApi(page, { user: author });
    // 覆盖 installApi 默认的 { enabled: false }，两条用例分别验证关闭 / 开启。
    await page.route('**/api/v1/ai-personal-courses/capabilities', route =>
      route.fulfill({ status: 200, json: { enabled } }),
    );
    const bodies: Array<Record<string, unknown>> = [];
    await page.route('**/api/v1/learning-projects', route => {
      const request = route.request();
      let body: Record<string, unknown> = {};
      try {
        body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
      } catch {
        body = { __unparsed: request.postData() ?? '' };
      }
      bodies.push(body);
      return route.fulfill({ status: 429, json: { message: '模拟额度不足', code: 'BUDGET_EXCEEDED' } });
    });
    await page.addInitScript(() => {
      sessionStorage.setItem('aicourse.draftQuestion', '原草稿');
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            (window as unknown as { copied?: string }).copied = text;
          },
        },
      });
    });

    await openTopic(page, worksTopic);
    const questionWork = page.locator('[data-question-work]').first();
    await expect(questionWork).toBeVisible();
    await questionWork.click();

    const active = page.locator('[data-work-id][aria-pressed="true"]');
    await expect(active).toBeFocused();
    await expect(active).toContainText('另一位作者的同题讲解');
    // 作品列表只拉一次：问题列表与作品区共用同一份缓存。
    expect(state.apiCalls.filter(call => call === `GET ${TOPICS_BASE}/studio/works`)).toHaveLength(1);
    expect(state.externalCalls).toHaveLength(0);
    expect(state.workPosts).toHaveLength(0);

    await page.getByRole('button', { name: '整理私人学习问题' }).click();
    const question = '能举一个解决并行编辑冲突的例子吗？';
    const form = page.locator('#topic-learning-question');
    await expect(form).toHaveValue('');
    await form.fill(question);
    await page.getByRole('button', { name: '复制问题', exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { copied?: string }).copied))
      .toBe(question);
    // 只复制问题，不触发任何生成。
    expect(bodies).toHaveLength(0);

    if (enabled) {
      await page.getByRole('button', { name: '去课程工坊', exact: true }).click();
      await expect(page).toHaveURL(/\/ai-courses\/new$/);
      const input = page.locator('#course-question');
      await expect(input).toHaveValue(question);

      const snapshot = () =>
        page.evaluate(() => {
          const dump = (store: Storage) => {
            const entries: Array<[string, string]> = [];
            for (let index = 0; index < store.length; index += 1) {
              const key = store.key(index);
              if (key !== null) entries.push([key, store.getItem(key) ?? '']);
            }
            return entries;
          };
          return {
            draft: sessionStorage.getItem('aicourse.draftQuestion'),
            stored: JSON.stringify([history.state, dump(sessionStorage), dump(localStorage)]),
          };
        });

      const handover = await snapshot();
      expect(handover.draft, '交接不得覆盖原有会话草稿').toBe('原草稿');
      expect(handover.stored, '问题不得进入 history / 持久存储').not.toContain(question);
      expect(page.url(), '问题不得进入 URL').not.toContain(encodeURIComponent(question));

      const submitted = question + ' 请写出步骤。';
      await input.fill(submitted);
      // 明确提交前不生成。
      expect(bodies).toHaveLength(0);
      await page.getByRole('button', { name: '开始设计课程' }).click();
      await expect.poll(() => bodies.length).toBe(1);
      expect(bodies[0]?.question).toBe(submitted);
      // 只带问题本身，不夹带作品标题 / 正文。
      expect(JSON.stringify(bodies)).not.toContain('另一位作者');
      const afterSubmit = await snapshot();
      expect(afterSubmit.draft, '提交失败后旧草稿仍在').toBe('原草稿');
      expect(afterSubmit.stored).not.toContain(question);
      // 预算拒绝不得当成成功：仍停在创建页，问题保留可重试。
      await expect(page).toHaveURL(/\/ai-courses\/new$/);
      await expect(input).toHaveValue(submitted);
    } else {
      await expect(page.getByText(/AI 课程暂未开放/).first()).toBeVisible();
      await expect(page.getByRole('button', { name: '去课程工坊' })).toHaveCount(0);
      expect(bodies).toHaveLength(0);
    }
    expect(state.externalCalls).toEqual([]);
  });
}
