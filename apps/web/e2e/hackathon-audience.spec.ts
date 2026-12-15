/**
 * 黑客松报名库(跨届分析 + 回访)—— 桌面端 mock 验收。
 *
 * 契约(议题描述):
 *  - 入口: /admin/hackathons?view=audience 与 /admin/hackathons/:id/people?tab=audience
 *  - GET /api/v1/admin/hackathon-audience: sourceId? / targetId? / search? / segment? / channel? / followUp? / page / limit
 *  - PATCH /api/v1/admin/hackathon-audience/follow-up: 仅「来源有效 + 目标无任何报名记录」可改, 不发消息
 *  - summary 是人数, 只随来源/目标/渠道变化; 外层 total 是筛选后的名单数
 *
 * 本 spec 全程 mock: 所有 /api/** 由本地合成数据应答, 非 127.0.0.1:5500 的请求一律 abort,
 * 并在每个用例末尾断言「没有外网/真实请求」。
 *
 * 合成数据覆盖: 跨届按账号去重、取消后重报、草稿作品不计入 submitted、目标场已取消、
 * 已拒绝跟进、未发布/已取消/站外报名活动不计入统计。
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

type FollowUpStatus = 'pending' | 'contacted' | 'interested' | 'declined';

interface RawEvent {
  id: string;
  title: string;
  startDate: string;
  published: boolean;
  cancelled: boolean;
  registrationMode: 'internal' | 'external';
}

interface RawRegistration {
  userId: string;
  eventId: string;
  registeredAt: string;
  status: 'active' | 'cancelled';
  checkedIn?: boolean;
  /** 草稿不算 submitted */
  submission?: 'none' | 'draft' | 'submitted';
  winner?: boolean;
  invited?: boolean;
}

const SPRING_ID = 'aud-spring-2026';
const AUTUMN_ID = 'aud-autumn-2026';
const WINTER_ID = 'aud-winter-2027';
const SPRING_TITLE = '2026 春季黑客松';
const AUTUMN_TITLE = '2026 秋季黑客松';
const WINTER_TITLE = '2027 冬季黑客松';

const EVENTS: RawEvent[] = [
  { id: SPRING_ID, title: SPRING_TITLE, startDate: '2026-03-01T00:00:00.000Z', published: true, cancelled: false, registrationMode: 'internal' },
  { id: AUTUMN_ID, title: AUTUMN_TITLE, startDate: '2026-09-01T00:00:00.000Z', published: true, cancelled: false, registrationMode: 'internal' },
  { id: WINTER_ID, title: WINTER_TITLE, startDate: '2027-01-15T00:00:00.000Z', published: true, cancelled: false, registrationMode: 'internal' },
  // 以下三场不计入报名库: 未发布 / 活动已取消 / 站外报名
  { id: 'aud-draft-2026', title: '未发布草稿场', startDate: '2026-05-01T00:00:00.000Z', published: false, cancelled: false, registrationMode: 'internal' },
  { id: 'aud-cancelled-2026', title: '已取消场', startDate: '2026-06-01T00:00:00.000Z', published: true, cancelled: true, registrationMode: 'internal' },
  { id: 'aud-external-2026', title: '站外报名场', startDate: '2026-07-01T00:00:00.000Z', published: true, cancelled: false, registrationMode: 'external' },
];

const USERS: Record<string, { name: string; email: string }> = {
  'u-alpha': { name: '阿尔法', email: 'alpha@audience.test' },
  'u-beta': { name: '贝塔', email: 'beta@audience.test' },
  'u-gamma': { name: '伽马', email: 'gamma@audience.test' },
  'u-delta': { name: '德尔塔', email: 'delta@audience.test' },
  'u-epsilon': { name: '艾普西隆', email: 'epsilon@audience.test' },
  'u-zeta': { name: '泽塔', email: 'zeta@audience.test' },
  'u-eta': { name: '伊塔', email: 'eta@audience.test' },
  'u-theta': { name: '西塔', email: 'theta@audience.test' },
  'u-kappa': { name: '卡帕', email: 'kappa@audience.test' },
  // 只报名了不计入统计的活动, 报名库里必须看不到
  'u-iota': { name: '约塔', email: 'iota@audience.test' },
  'u-lambda': { name: '兰姆达', email: 'lambda@audience.test' },
  'u-mu': { name: '缪斯', email: 'mu@audience.test' },
};

const REGISTRATIONS: RawRegistration[] = [
  // 阿尔法: 春季 + 秋季都有效 → 总库 returning, 春季→秋季 converted
  { userId: 'u-alpha', eventId: SPRING_ID, registeredAt: '2026-02-01T09:00:00.000Z', status: 'active', checkedIn: true, submission: 'submitted', winner: true },
  { userId: 'u-alpha', eventId: AUTUMN_ID, registeredAt: '2026-08-10T09:00:00.000Z', status: 'active', checkedIn: true },
  // 贝塔: 春季有效(邀请渠道), 秋季没报名 → 可邀约
  { userId: 'u-beta', eventId: SPRING_ID, registeredAt: '2026-02-12T09:00:00.000Z', status: 'active', checkedIn: true, submission: 'submitted', invited: true },
  // 伽马: 春季有效, 秋季报名后取消 → 不算回流, 也不能跟进(目标场已有报名记录)
  { userId: 'u-gamma', eventId: SPRING_ID, registeredAt: '2026-02-08T09:00:00.000Z', status: 'active' },
  { userId: 'u-gamma', eventId: AUTUMN_ID, registeredAt: '2026-08-05T09:00:00.000Z', status: 'cancelled' },
  // 德尔塔: 春季有效, 秋季没报名, 但已标记「不再联系」→ 不进可邀约人群
  { userId: 'u-delta', eventId: SPRING_ID, registeredAt: '2026-02-15T09:00:00.000Z', status: 'active' },
  // 艾普西隆: 春季取消、秋季有效 → 总库仍算有效; 春季单场里是已取消
  { userId: 'u-epsilon', eventId: SPRING_ID, registeredAt: '2026-02-05T09:00:00.000Z', status: 'cancelled' },
  { userId: 'u-epsilon', eventId: AUTUMN_ID, registeredAt: '2026-08-15T09:00:00.000Z', status: 'active', submission: 'submitted' },
  // 泽塔: 只在秋季有效(邀请渠道 + 获奖)
  { userId: 'u-zeta', eventId: AUTUMN_ID, registeredAt: '2026-08-20T09:00:00.000Z', status: 'active', checkedIn: true, winner: true, invited: true },
  // 伊塔: 春季取消后重报(同一场两条记录), 作品只有草稿 → rejoined, submitted=false
  { userId: 'u-eta', eventId: SPRING_ID, registeredAt: '2026-02-10T09:00:00.000Z', status: 'cancelled' },
  { userId: 'u-eta', eventId: SPRING_ID, registeredAt: '2026-02-20T09:00:00.000Z', status: 'active', submission: 'draft' },
  // 西塔: 只在 2027 冬季场
  { userId: 'u-theta', eventId: WINTER_ID, registeredAt: '2026-12-20T09:00:00.000Z', status: 'active' },
  // 卡帕: 只有一条取消记录 → 在库内但 active=false
  { userId: 'u-kappa', eventId: AUTUMN_ID, registeredAt: '2026-08-18T09:00:00.000Z', status: 'cancelled' },
  // 不计入统计的活动
  { userId: 'u-iota', eventId: 'aud-draft-2026', registeredAt: '2026-04-01T09:00:00.000Z', status: 'active' },
  { userId: 'u-lambda', eventId: 'aud-external-2026', registeredAt: '2026-06-15T09:00:00.000Z', status: 'active' },
  { userId: 'u-mu', eventId: 'aud-cancelled-2026', registeredAt: '2026-05-20T09:00:00.000Z', status: 'active' },
];

/** 仅已发布、未取消、站内报名的活动进入统计 */
const COUNTED_EVENTS = EVENTS.filter((event) => event.published && !event.cancelled && event.registrationMode === 'internal');
const COUNTED_IDS = new Set(COUNTED_EVENTS.map((event) => event.id));
const EXCLUDED_IDS = EVENTS.filter((event) => !COUNTED_IDS.has(event.id)).map((event) => event.id);
const EVENT_BY_ID = new Map(EVENTS.map((event) => [event.id, event] as const));

const FOLLOW_UP_LABELS = ['待跟进', '已联系', '有意向', '不再联系'];
/** 成功提示不能出现在失败之后 */
const SUCCESS_TEXT = /(保存|记录|更新|提交)成功|已保存|已记录|已更新/;

function followUpKey(sourceId: string, targetId: string, userId: string): string {
  return `${sourceId}|${targetId}|${userId}`;
}

function isFollowUpAllowed(sourceId: string, targetId: string, userId: string): boolean {
  const history = REGISTRATIONS.filter((reg) => COUNTED_IDS.has(reg.eventId) && reg.userId === userId);
  const sourceActive = history.some((reg) => reg.eventId === sourceId && reg.status === 'active');
  const targetHasRecord = history.some((reg) => reg.eventId === targetId);
  return sourceActive && !targetHasRecord;
}

interface AudienceRow {
  userId: string;
  name: string;
  email: string;
  eventCount: number;
  registeredAt: string;
  eventTitle: string;
  active: boolean;
  checkedIn: boolean;
  submitted: boolean;
  winner: boolean;
  rejoined: boolean;
  invited: boolean;
  returning: boolean;
  converted: boolean;
  followUp: FollowUpStatus;
  canFollowUp: boolean;
  /** 仅 mock 内部使用: 未回流可邀约 */
  prospect: boolean;
}

const SEGMENTS: Record<string, (row: AudienceRow) => boolean> = {
  all: () => true,
  active: (row) => row.active,
  cancelled: (row) => !row.active,
  returning: (row) => row.returning,
  checked_in: (row) => row.checkedIn,
  submitted: (row) => row.submitted,
  unsubmitted: (row) => row.active && !row.submitted,
  winner: (row) => row.winner,
  rejoined: (row) => row.rejoined,
  converted: (row) => row.converted,
  prospects: (row) => row.prospect,
};

/** 按契约聚合报名库响应 */
function buildAudience(query: URLSearchParams, followUps: Map<string, FollowUpStatus>) {
  const sourceId = query.get('sourceId') || '';
  const targetId = query.get('targetId') || '';
  const segment = query.get('segment') || 'all';
  const channel = query.get('channel') || 'all';
  const followUpFilter = query.get('followUp') || 'all';
  const search = (query.get('search') || '').trim().toLowerCase();
  const page = Math.max(1, Number(query.get('page') || 1) || 1);
  const limit = Math.max(1, Number(query.get('limit') || 20) || 20);

  const source = sourceId ? EVENT_BY_ID.get(sourceId) : undefined;
  const historyByUser = new Map<string, RawRegistration[]>();
  for (const reg of REGISTRATIONS) {
    if (!COUNTED_IDS.has(reg.eventId)) continue;
    const list = historyByUser.get(reg.userId) ?? [];
    list.push(reg);
    historyByUser.set(reg.userId, list);
  }

  const rows: AudienceRow[] = [];
  for (const [userId, history] of historyByUser) {
    const scope = sourceId ? history.filter((reg) => reg.eventId === sourceId) : history;
    if (scope.length === 0) continue; // 单场视角只看该场报名记录
    const activeRegs = scope.filter((reg) => reg.status === 'active');
    const active = activeRegs.length > 0;
    const activeEvents = new Set(history.filter((reg) => reg.status === 'active').map((reg) => reg.eventId));
    const latest = [...scope].sort((a, b) => b.registeredAt.localeCompare(a.registeredAt))[0];
    const targetRegs = targetId ? history.filter((reg) => reg.eventId === targetId) : [];
    const followUp: FollowUpStatus =
      sourceId && targetId ? followUps.get(followUpKey(sourceId, targetId, userId)) ?? 'pending' : 'pending';
    const canFollowUp = Boolean(sourceId && targetId) && active && targetRegs.length === 0;

    rows.push({
      userId,
      name: USERS[userId].name,
      email: USERS[userId].email,
      eventCount: activeEvents.size,
      registeredAt: latest.registeredAt,
      eventTitle: EVENT_BY_ID.get(latest.eventId)!.title,
      active,
      checkedIn: activeRegs.some((reg) => reg.checkedIn),
      submitted: activeRegs.some((reg) => reg.submission === 'submitted'),
      winner: activeRegs.some((reg) => reg.winner),
      rejoined: activeRegs.some((reg) => scope.some((other) => other.eventId === reg.eventId && other.status === 'cancelled')),
      invited: activeRegs.some((reg) => reg.invited),
      // 总库: 有效 ≥ 2 场; 单场: 有 startDate 更早的有效报名
      returning: source
        ? [...activeEvents].some((eventId) => EVENT_BY_ID.get(eventId)!.startDate < source.startDate)
        : activeEvents.size >= 2,
      converted: Boolean(sourceId && targetId) && active && targetRegs.some((reg) => reg.status === 'active'),
      followUp,
      canFollowUp,
      prospect: canFollowUp && followUp !== 'declined',
    });
  }

  // summary 只按来源/目标/渠道算, 不受人群筛选、跟进状态、关键词、分页影响
  const channelRows = rows.filter((row) => channel === 'all' || (channel === 'invited' ? row.invited : !row.invited));
  const count = (predicate: (row: AudienceRow) => boolean) => channelRows.filter(predicate).length;
  const summary = {
    total: channelRows.length,
    active: count((row) => row.active),
    cancelled: count((row) => !row.active),
    returning: count((row) => row.returning),
    checkedIn: count((row) => row.checkedIn),
    submitted: count((row) => row.submitted),
    winners: count((row) => row.winner),
    rejoined: count((row) => row.rejoined),
    invited: count((row) => row.invited),
    converted: count((row) => row.converted),
    prospects: count((row) => row.prospect),
    contacted: count((row) => row.followUp === 'contacted'),
    interested: count((row) => row.followUp === 'interested'),
    declined: count((row) => row.followUp === 'declined'),
  };

  const filtered = channelRows.filter((row) => {
    if (!SEGMENTS[segment]) return false;
    if (!SEGMENTS[segment](row)) return false;
    if (followUpFilter !== 'all' && row.followUp !== followUpFilter) return false;
    if (search && !row.name.toLowerCase().includes(search) && !row.email.toLowerCase().includes(search)) return false;
    return true;
  });

  const items = filtered.slice((page - 1) * limit, page * limit).map(({ prospect: _prospect, ...item }) => item);

  return {
    events: [...COUNTED_EVENTS]
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .map(({ id, title, startDate }) => ({ id, title, startDate })),
    summary,
    items,
    total: filtered.length,
    page,
    limit,
  };
}

const ADMIN_USER = { id: 'admin-audience', name: '测试管理员', email: 'admin@audience.test', role: 'admin' };
const STUDENT_USER = { id: 'student-audience', name: '测试学员', email: 'student@audience.test', role: 'student' };
const TOKEN = 'local-audience-test-token';
const ALLOWED_ORIGINS = new Set(['http://127.0.0.1:5500', 'http://localhost:5500']);

interface Recorder {
  audienceQueries: URLSearchParams[];
  followUpBodies: Array<Record<string, unknown>>;
  followUpResults: number[];
  /** 除 GET 之外的所有 API 写请求, 用来确认「记录跟进不发送消息」 */
  writes: string[];
  external: string[];
}

let activeRecorder: Recorder | null = null;

function toAdminActivity(event: RawEvent) {
  return {
    id: event.id,
    title: event.title,
    description: '报名库合成数据',
    status: event.published ? 'active' : 'draft',
    startDate: event.startDate,
    endDate: event.startDate,
    registrationMode: event.registrationMode,
    registrationFields: [],
    allowInvitations: true,
    inviteRewardEnabled: false,
    channel: 'open',
    _count: { registrations: 0 },
  };
}

async function installAudienceMocks(
  page: Page,
  options: { role?: 'admin' | 'student'; failFirstFollowUp?: boolean } = {},
): Promise<Recorder> {
  const role = options.role ?? 'admin';
  const recorder: Recorder = { audienceQueries: [], followUpBodies: [], followUpResults: [], writes: [], external: [] };
  activeRecorder = recorder;
  const followUps = new Map<string, FollowUpStatus>([[followUpKey(SPRING_ID, AUTUMN_ID, 'u-delta'), 'declined']]);

  await page.addInitScript((token: string) => {
    sessionStorage.setItem('aicourse.accessToken', token);
  }, TOKEN);

  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!url.protocol.startsWith('http')) return route.continue();
    if (!ALLOWED_ORIGINS.has(url.origin)) {
      recorder.external.push(url.href);
      return route.abort();
    }
    const path = url.pathname;
    if (!path.startsWith('/api/')) return route.continue();

    const method = request.method();
    if (method !== 'GET' && method !== 'HEAD') recorder.writes.push(`${method} ${path}`);
    const fulfill = (json: unknown, status = 200) => route.fulfill({ status, json });
    const me = role === 'admin' ? ADMIN_USER : STUDENT_USER;

    if (path === '/api/v1/users/me') return fulfill(me);
    if (path === '/api/v1/auth/providers') return fulfill({ providers: [] });
    if (path.endsWith('/auth/refresh')) return fulfill({ accessToken: TOKEN, user: me });

    if (path === '/api/v1/admin/hackathon-audience/follow-up') {
      if (role !== 'admin') return fulfill({ message: 'Forbidden' }, 403);
      let body: Record<string, unknown> = {};
      try {
        body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
      } catch {
        body = {};
      }
      recorder.followUpBodies.push(body);
      const sourceId = String(body.sourceId ?? '');
      const targetId = String(body.targetId ?? '');
      const userId = String(body.userId ?? '');
      const status = body.status as FollowUpStatus;

      if (options.failFirstFollowUp && recorder.followUpBodies.length === 1) {
        recorder.followUpResults.push(500);
        return fulfill({ message: '跟进状态保存失败' }, 500);
      }
      if (!isFollowUpAllowed(sourceId, targetId, userId)) {
        recorder.followUpResults.push(400);
        return fulfill({ message: '该用户不满足跟进条件' }, 400);
      }
      recorder.followUpResults.push(200);
      followUps.set(followUpKey(sourceId, targetId, userId), status);
      return fulfill({ status });
    }

    if (path === '/api/v1/admin/hackathon-audience') {
      if (role !== 'admin') return fulfill({ message: 'Forbidden' }, 403);
      recorder.audienceQueries.push(url.searchParams);
      return fulfill(buildAudience(url.searchParams, followUps));
    }

    // 活动列表故意带上未发布/已取消/站外报名的场次: 报名库下拉若从这里取数就会漏进不该统计的活动
    if (path === '/api/v1/hackathons') return fulfill(EVENTS.map(toAdminActivity));
    if (path.startsWith('/api/v1/hackathons/')) {
      const id = path.split('/')[4];
      const event = EVENT_BY_ID.get(id);
      if (!event) return fulfill({ message: 'Not Found' }, 404);
      if (path.endsWith('/registrations/summary')) {
        return fulfill({ total: 0, active: 0, cancelled: 0, pending: 0, approved: 0, waitlisted: 0, rejected: 0 });
      }
      if (path.endsWith('/registrations')) return fulfill({ total: 0, items: [] });
      if (path.endsWith('/submissions')) return fulfill({ total: 0, items: [] });
      if (path.endsWith('/invitations')) return fulfill({ total: 0, items: [] });
      if (path.endsWith('/my-registration')) return fulfill(null);
      return fulfill(toAdminActivity(event));
    }
    if (path.endsWith('/site/stats')) {
      return fulfill({
        activeLearners: 0, totalCourses: 0, totalProjects: 0, totalDegrees: 0,
        activeHackathonCount: 0, currentTermLabel: '2026 Q4', featuredCourse: null,
      });
    }
    if (/site-settings|page-settings|capabilities|i18n/.test(path)) return fulfill({});
    return fulfill([]);
  });

  return recorder;
}

/** 关键词输入框: AudiencePanel 使用 aria-label="搜索姓名或邮箱" + 搜索按钮 */
async function searchKeyword(page: Page, keyword: string): Promise<void> {
  const box = page.getByLabel('搜索姓名或邮箱', { exact: true });
  await box.fill(keyword);
  await page.getByRole('button', { name: '搜索', exact: true }).click();
}

/** 获取 select 下所有 option.value（活动选项文案带日期后缀，不能按纯标题比对） */
async function optionValues(select: Locator): Promise<string[]> {
  return select.locator('option').evaluateAll((options) =>
    options.map((option) => (option as HTMLOptionElement).value),
  );
}

/** 按活动 ID 选择来源/目标活动，并断言选中值 */
async function chooseEvent(page: Page, label: string, eventId: string): Promise<void> {
  const control = page.getByLabel(label, { exact: true });
  if ((await control.inputValue()) !== eventId) {
    await control.selectOption(eventId);
  }
  await expect(control).toHaveValue(eventId);
}

/** 人群筛选按钮: AudiencePanel 使用带 aria-pressed 的分群按钮组 */
function segmentButton(page: Page, name: RegExp): Locator {
  return page
    .getByRole('group', { name: '人群分群筛选' })
    .getByRole('button', { name })
    .and(page.locator('[aria-pressed]'));
}

/** 表格内可操作的人工跟进下拉（不可跟进行渲染为 disabled，顶部筛选 select 不在 tbody 内） */
function enabledFollowUpSelects(page: Page): Locator {
  return page.locator('tbody select:enabled');
}

/** 名单表格行 */
function rowOf(page: Page, name: string): Locator {
  return page.getByRole('row').filter({ hasText: name });
}

test.describe('黑客松报名库 · 跨届分析与回访', () => {
  test.afterEach(() => {
    // 全程不允许外网或真实请求
    expect(activeRecorder?.external ?? []).toEqual([]);
  });

  test('总库入口: 跨届按账号去重, 关键词与人群筛选只改名单', async ({ page, isMobile }) => {
    // AdminLayout 在 <md 视口整页拦截并提示桌面访问(产品行为), 移动端没有报名库可测
    test.skip(isMobile, 'admin layout requires desktop viewport');
    const recorder = await installAudienceMocks(page);
    await page.goto('/admin/hackathons?view=audience');

    const source = page.getByLabel('来源活动', { exact: true });
    await expect(source).toBeVisible();
    await expect.poll(() => recorder.audienceQueries.length).toBeGreaterThan(0);
    const first = recorder.audienceQueries[0];
    expect(first.get('sourceId') || '').toBe(''); // 空 = 跨届总库
    expect(first.get('targetId') || '').toBe('');
    expect(first.has('segment')).toBe(false); // 选「全部」时 API 省略 segment
    expect(Number(first.get('page') || 1)).toBe(1);
    // 契约只规定 limit 默认 20, 前端显式传别的页长不算缺陷, 只要求是正整数
    expect(Number(first.get('limit') || 20)).toBeGreaterThan(0);

    // 名单按账号去重: 阿尔法春季 + 秋季都有效, 只出现一行
    await expect(rowOf(page, '阿尔法')).toHaveCount(1);
    await expect(rowOf(page, '泽塔')).toBeVisible(); // 只在秋季报名也进总库
    await expect(rowOf(page, '艾普西隆')).toBeVisible(); // 春季取消、秋季有效 → 仍算有效
    await expect(rowOf(page, '卡帕')).toBeVisible(); // 只有取消记录 → 在库内但 active=false
    for (const name of ['约塔', '兰姆达', '缪斯']) {
      await expect(page.getByText(name, { exact: true })).toHaveCount(0); // 未发布 / 站外 / 已取消活动不计入
    }

    // 来源活动下拉仅包含纳入统计的活动，不泄漏未发布 / 已取消 / 站外报名活动
    await expect(source).toHaveValue('');
    const offeredSources = await optionValues(source);
    expect(offeredSources).toContain(SPRING_ID);
    expect(offeredSources).toContain(AUTUMN_ID);
    expect(offeredSources).toContain(WINTER_ID);
    for (const excludedId of EXCLUDED_IDS) {
      expect(offeredSources).not.toContain(excludedId);
    }

    // 未选来源时不能选目标
    const target = page.getByLabel('目标活动', { exact: true });
    await expect(target).toBeDisabled();
    const offeredTargets = await optionValues(target);
    expect(offeredTargets.filter((value) => COUNTED_IDS.has(value))).toEqual([]);
    await expect(segmentButton(page, /^待邀约/)).toBeDisabled();

    // 人群筛选: 老参赛者(returning) = 有效报名 ≥ 2 场
    const returningBtn = segmentButton(page, /^老参赛者/);
    await returningBtn.click();
    await expect(returningBtn).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => recorder.audienceQueries.at(-1)?.get('segment')).toBe('returning');
    await expect(rowOf(page, '阿尔法')).toBeVisible();
    await expect(rowOf(page, '贝塔')).toHaveCount(0);

    // 关键词: 姓名与邮箱都能命中, 且只改名单
    await searchKeyword(page, '贝塔');
    await expect.poll(() => recorder.audienceQueries.at(-1)?.get('search')).toBe('贝塔');
    await expect(rowOf(page, '贝塔')).toHaveCount(0); // 仍在老参赛者人群内

    // 切回「全部」: 按钮 aria-pressed=true, API 省略 segment 参数
    const allBtn = segmentButton(page, /^全部/);
    await allBtn.click();
    await expect(allBtn).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => {
      const latest = recorder.audienceQueries.at(-1);
      return latest?.get('search') === '贝塔' && !latest.has('segment');
    }).toBe(true);
    await expect(rowOf(page, '贝塔')).toBeVisible();
    await expect(rowOf(page, '阿尔法')).toHaveCount(0);

    await searchKeyword(page, 'zeta@audience.test');
    await expect.poll(() => recorder.audienceQueries.at(-1)?.get('search')).toBe('zeta@audience.test');
    await expect(rowOf(page, '泽塔')).toBeVisible();
    await expect(rowOf(page, '贝塔')).toHaveCount(0);
  });

  test('单场入口: 目标活动只给更晚场次, 回流率与未回流可邀约人群', async ({ page, isMobile }) => {
    test.skip(isMobile, 'admin layout requires desktop viewport');
    const recorder = await installAudienceMocks(page);
    await page.goto(`/admin/hackathons/${SPRING_ID}/people?tab=audience`);

    await expect(page.getByRole('tab', { name: '报名库' })).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => recorder.audienceQueries.at(-1)?.get('sourceId')).toBe(SPRING_ID);
    const source = page.getByLabel('来源活动', { exact: true });
    await expect(source).toHaveValue(SPRING_ID);

    // 目标活动只允许 startDate 严格更晚的场次(用 option.value 核验)
    const target = page.getByLabel('目标活动', { exact: true });
    await expect(target).toBeEnabled();
    const offeredFromSpring = await optionValues(target);
    expect(offeredFromSpring).toContain(AUTUMN_ID);
    expect(offeredFromSpring).toContain(WINTER_ID);
    expect(offeredFromSpring).not.toContain(SPRING_ID);

    await target.selectOption(AUTUMN_ID);
    await expect(target).toHaveValue(AUTUMN_ID);
    await expect.poll(() => recorder.audienceQueries.at(-1)?.get('targetId')).toBe(AUTUMN_ID);

    // 回流率 = converted / active = 1 / 5 = 20.0%, 并核验实际提醒正文
    const targetSummary = page.locator('[aria-label="目标活动回流分析"]');
    await expect(targetSummary).toContainText(/回流率[\s\S]{0,24}20\.0%/);
    await expect(targetSummary).toContainText('已回流 1 / 来源有效 5 人');
    await expect(targetSummary).toContainText(`目标：${AUTUMN_TITLE} · 仅人工记录，不发送消息`);
    await expect(page.locator('body')).toContainText('仅来源有效且目标无报名记录（含已取消）的参赛者可记录人工跟进');
    await expect(rowOf(page, '阿尔法')).toBeVisible(); // 已回流
    await expect(rowOf(page, '伽马')).toBeVisible(); // 目标场已取消 → 不算回流
    await expect(rowOf(page, '艾普西隆')).toBeVisible(); // 春季已取消
    await expect(rowOf(page, '泽塔')).toHaveCount(0); // 春季没报名 → 不在本场名单

    // 钻到「待邀约」(prospects) 人群: 贝塔 / 伊塔
    const prospectsBtn = segmentButton(page, /^待邀约/);
    await prospectsBtn.click();
    await expect(prospectsBtn).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => recorder.audienceQueries.at(-1)?.get('segment')).toBe('prospects');
    await expect(rowOf(page, '贝塔')).toBeVisible();
    await expect(rowOf(page, '伊塔')).toBeVisible();
    for (const name of ['阿尔法', '伽马', '德尔塔', '艾普西隆']) {
      await expect(rowOf(page, name)).toHaveCount(0);
    }
    // summary 不受名单人群筛选影响: 回流率仍是 20.0%
    await expect(targetSummary).toContainText(/回流率[\s\S]{0,24}20\.0%/);

    // 换更晚的来源: 更早的春季场不能作为目标, 且换来源要清掉原目标与目标专属分群
    await chooseEvent(page, '来源活动', AUTUMN_ID);
    await expect.poll(() => recorder.audienceQueries.at(-1)?.get('sourceId')).toBe(AUTUMN_ID);
    expect(recorder.audienceQueries.at(-1)?.get('targetId') || '').toBe('');
    expect(recorder.audienceQueries.at(-1)?.has('segment')).toBe(false);
    await expect(target).toHaveValue('');
    const offeredFromAutumn = await optionValues(target);
    expect(offeredFromAutumn).not.toContain(SPRING_ID);
    expect(offeredFromAutumn).not.toContain(AUTUMN_ID);
    expect(offeredFromAutumn).toContain(WINTER_ID);
  });

  test('人工跟进: 失败回滚且不报成功, 可重试, 成功后状态保留', async ({ page, isMobile }) => {
    test.skip(isMobile, 'admin layout requires desktop viewport');
    const recorder = await installAudienceMocks(page, { failFirstFollowUp: true });
    await page.goto(`/admin/hackathons/${SPRING_ID}/people?tab=audience`);
    await expect(page.getByLabel('来源活动', { exact: true })).toHaveValue(SPRING_ID);
    await chooseEvent(page, '目标活动', AUTUMN_ID);
    await expect.poll(() => recorder.audienceQueries.at(-1)?.get('targetId')).toBe(AUTUMN_ID);

    // 只有「来源有效 + 目标无任何报名记录」可跟进: 贝塔 / 德尔塔 / 伊塔
    await expect(enabledFollowUpSelects(page)).toHaveCount(3);
    const gammaRow = rowOf(page, '伽马');
    await expect(gammaRow).toBeVisible(); // 目标场有取消记录 → 不可跟进(下拉禁用 + 说明原因)
    await expect(gammaRow.locator('select')).toBeDisabled();
    await expect(gammaRow).toContainText('目标已有记录或已取消，不可跟进');
    await expect(rowOf(page, '阿尔法').locator('select')).toBeDisabled();
    await expect(rowOf(page, '艾普西隆').locator('select')).toBeDisabled();
    await expect(rowOf(page, '德尔塔').locator('select')).toHaveValue('declined');
    await expect(rowOf(page, '德尔塔').locator('select').locator('option:checked')).toHaveText('不再联系');

    const beta = rowOf(page, '贝塔');
    const betaSelect = beta.locator('select');
    await expect(betaSelect).toBeEnabled();
    await expect(betaSelect).toHaveValue('pending');
    await expect(betaSelect.locator('option')).toHaveText(FOLLOW_UP_LABELS);

    // 第一次选择「已联系」即发 PATCH, 500 失败必须回滚为「待跟进」并显示错误提醒, 不能报成功
    await betaSelect.selectOption('contacted');
    await expect.poll(() => recorder.followUpBodies.length).toBe(1);
    expect(recorder.followUpBodies[0]).toEqual({ sourceId: SPRING_ID, targetId: AUTUMN_ID, userId: 'u-beta', status: 'contacted' });
    expect(recorder.followUpResults[0]).toBe(500);
    const errorAlert = page.getByRole('alert');
    await expect(errorAlert).toBeVisible();
    await expect(errorAlert).toContainText('更新「贝塔」跟进状态失败：跟进状态保存失败');
    await expect(page.locator('body')).not.toContainText(SUCCESS_TEXT); // 失败不报成功
    await expect(betaSelect).toBeEnabled();
    await expect(betaSelect).toHaveValue('pending');
    await expect(betaSelect.locator('option:checked')).toHaveText('待跟进'); // 500 失败回滚为待跟进

    // 第二次选择「已联系」重试成功
    await betaSelect.selectOption('contacted');
    await expect.poll(() => recorder.followUpBodies.length).toBe(2);
    expect(recorder.followUpResults).toEqual([500, 200]);
    expect(recorder.followUpBodies[1]).toEqual({ sourceId: SPRING_ID, targetId: AUTUMN_ID, userId: 'u-beta', status: 'contacted' });
    await expect(errorAlert).toHaveCount(0);
    await expect(page.locator('body')).toContainText('已更新「贝塔」跟进状态为「已联系」');
    await expect(betaSelect).toHaveValue('contacted');
    await expect(betaSelect.locator('option:checked')).toHaveText('已联系');

    // 状态保留: 刷新后服务端仍是「已联系」, 德尔塔仍是「不再联系」
    await page.reload();
    await expect(page.getByLabel('来源活动', { exact: true })).toHaveValue(SPRING_ID);
    await chooseEvent(page, '目标活动', AUTUMN_ID);
    await expect(rowOf(page, '贝塔').locator('select')).toHaveValue('contacted');
    await expect(rowOf(page, '贝塔').locator('select').locator('option:checked')).toHaveText('已联系');
    await expect(rowOf(page, '德尔塔').locator('select')).toHaveValue('declined');
    await expect(rowOf(page, '德尔塔').locator('select').locator('option:checked')).toHaveText('不再联系');

    // 记录跟进不发送消息: 除两次 follow-up PATCH 外没有任何写请求
    expect(recorder.writes).toEqual([
      'PATCH /api/v1/admin/hackathon-audience/follow-up',
      'PATCH /api/v1/admin/hackathon-audience/follow-up',
    ]);
  });

  test('权限隔离: 非管理员进不了报名库, 也不产生报名库请求', async ({ page, isMobile }) => {
    test.skip(isMobile, 'admin layout requires desktop viewport');
    const recorder = await installAudienceMocks(page, { role: 'student' });

    await page.goto('/admin/hackathons?view=audience');
    await expect(page).toHaveURL(/\/403$/);
    await expect(page.locator('body')).toContainText('你当前账号没有访问该资源的权限');

    await page.goto(`/admin/hackathons/${SPRING_ID}/people?tab=audience`);
    await expect(page).toHaveURL(/\/403$/);
    await expect(page.locator('body')).toContainText('你当前账号没有访问该资源的权限');

    for (const name of ['阿尔法', '贝塔', '伽马']) {
      await expect(page.getByText(name, { exact: true })).toHaveCount(0);
    }
    expect(recorder.audienceQueries).toEqual([]);
    expect(recorder.writes).toEqual([]);
  });
});
