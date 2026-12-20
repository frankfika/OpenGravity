import { topicScene, type TopicScene, type TopicSubmission, type TopicWork } from '@secondplanet/shared-types';
import { topicsApi } from '../../lib/topicsApi';

export const TOPICS_ROOT = '/labs/topics';

export const normalizeText = (value: string) =>
  value.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '');

export const repoUrl = (repo: string) =>
  'https://scion.opencsg.com/' + repo.replace(/^user\//, '');

export const inputStyle =
  'w-full rounded-xl border border-neutral-300 bg-neutral-0 px-4 py-3 text-base text-neutral-900 placeholder:text-neutral-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500';

export const WORK_STATUS_META: Record<
  TopicWork['status'],
  { label: string; badgeClass: string; description: string }
> = {
  pending: {
    label: '待审核',
    badgeClass: 'bg-info-100 text-info-700',
    description: '已收到投稿，等待管理员审核后公开发布。',
  },
  returned: {
    label: '已退回',
    badgeClass: 'bg-warning-100 text-warning-700',
    description: '管理员已退回此版本，请根据意见修改后重新提交。',
  },
  failed: {
    label: '发布失败',
    badgeClass: 'bg-danger-100 text-danger-700',
    description: '发布流程未成功完成，可由管理员重试发布或继续修改。',
  },
  published: {
    label: '已发布',
    badgeClass: 'bg-success-100 text-success-700',
    description: '该版本已公开展示，所有人均可阅读。',
  },
};

export interface WorkDraft {
  mode: 'new' | 'revise' | 'remix';
  workId: string;
  baseVersion: number;
  requestId: string;
  title: string;
  byline: string;
  scenes: TopicScene[];
  allowRemix: boolean;
  questionNumbers: number[];
  derivedFrom?: TopicSubmission['derivedFrom'];
  sourceByline?: string;
  sourceTitle?: string;
  reviewNote?: string;
  previousStatus?: TopicWork['status'];
}

export function createNewDraft(defaultByline = ''): WorkDraft {
  return {
    mode: 'new',
    workId: crypto.randomUUID(),
    baseVersion: 0,
    requestId: crypto.randomUUID(),
    title: '',
    byline: defaultByline.trim().slice(0, 60),
    scenes: [{ heading: '', text: '' }],
    allowRemix: true,
    questionNumbers: [],
  };
}

export function createRevisionDraft(work: TopicWork): WorkDraft {
  const scenes = validateWorkScenes(work.scenes).valid
    ? work.scenes.map(scene => ({ heading: scene.heading, text: scene.text }))
    : [{ heading: '', text: '' }];
  return {
    mode: 'revise',
    workId: work.workId,
    baseVersion: work.version,
    requestId: crypto.randomUUID(),
    title: work.title,
    byline: work.byline,
    scenes,
    allowRemix: work.allowRemix,
    questionNumbers: Array.from(new Set(work.questionNumbers ?? [])).slice(0, 20),
    derivedFrom: work.derivedFrom ? { ...work.derivedFrom } : undefined,
    sourceByline: work.sourceByline,
    reviewNote: work.reviewNote,
    previousStatus: work.status,
  };
}

export function createRemixDraft(work: TopicWork, defaultByline = ''): WorkDraft {
  const suffix = '（改编）';
  const baseTitle = work.title.trim();
  const title =
    baseTitle.length + suffix.length <= 120
      ? baseTitle + suffix
      : baseTitle.slice(0, 120 - suffix.length) + suffix;
  const scenes = validateWorkScenes(work.scenes).valid
    ? work.scenes.map(scene => ({ heading: scene.heading, text: scene.text }))
    : [{ heading: '', text: '' }];
  return {
    mode: 'remix',
    workId: crypto.randomUUID(),
    baseVersion: 0,
    requestId: crypto.randomUUID(),
    title,
    byline: defaultByline.trim().slice(0, 60),
    scenes,
    allowRemix: true,
    questionNumbers: Array.from(new Set(work.questionNumbers ?? [])).slice(0, 20),
    derivedFrom: {
      topicKey: work.topicKey,
      workId: work.workId,
      version: work.version,
    },
    sourceByline: work.byline,
    sourceTitle: work.title,
  };
}

export function validateWorkScenes(
  scenes: unknown,
): { valid: true; scenes: TopicScene[] } | { valid: false; reason: string } {
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return { valid: false, reason: '作品缺少可播放的场景内容。' };
  }
  const parsed: TopicScene[] = [];
  for (let i = 0; i < scenes.length; i += 1) {
    const result = topicScene.safeParse(scenes[i]);
    if (!result.success) {
      return { valid: false, reason: `第 ${i + 1} 页场景内容格式异常，无法播放。` };
    }
    parsed.push(result.data);
  }
  return { valid: true, scenes: parsed };
}

export function getHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const record = error as { status?: unknown; response?: { status?: unknown } };
  if (typeof record.response?.status === 'number') return record.response.status;
  if (typeof record.status === 'number') return record.status;
  return undefined;
}

export function getApiErrorMessage(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const record = error as {
    message?: unknown;
    response?: { data?: { message?: unknown; error?: unknown } };
  };
  const dataMessage = record.response?.data?.message;
  if (typeof dataMessage === 'string' && dataMessage.trim()) return dataMessage.trim();
  if (Array.isArray(dataMessage)) {
    const joined = dataMessage.filter((item): item is string => typeof item === 'string').join('；');
    if (joined.trim()) return joined.trim();
  }
  if (typeof record.message === 'string' && record.message.trim()) return record.message.trim();
  return undefined;
}

export function buildSubmissionPayload(draft: WorkDraft): TopicSubmission {
  const payload: TopicSubmission = {
    workId: draft.workId,
    baseVersion: draft.baseVersion,
    requestId: draft.requestId,
    title: draft.title.trim(),
    byline: draft.byline.trim(),
    scenes: draft.scenes.map(scene => ({
      heading: scene.heading.trim(),
      text: scene.text.trim(),
    })),
    allowRemix: draft.allowRemix,
    questionNumbers: Array.from(new Set(draft.questionNumbers)).slice(0, 20),
    confirmPublic: true,
  };
  if (draft.derivedFrom) {
    payload.derivedFrom = { ...draft.derivedFrom };
  }
  return payload;
}

export const workVersionKey = (work: Pick<TopicWork, 'workId' | 'version'>) =>
  `${work.workId}@${work.version}`;

// Shared by the question list and TopicWorksSection so both reuse one cache entry.
export function topicWorksQueryOptions(topicKey: string, enabled: boolean) {
  return {
    queryKey: ['topic-works', topicKey] as const,
    queryFn: () => topicsApi.works(topicKey),
    enabled,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: true,
  } as const;
}

// Current published version per workId, scoped to this topic and playable scenes.
export function publishedTopicWorks(works: TopicWork[] | undefined, topicKey: string): TopicWork[] {
  const byId = new Map<string, TopicWork>();
  for (const work of works ?? []) {
    if (work.topicKey !== topicKey || work.status !== 'published') continue;
    if (!validateWorkScenes(work.scenes).valid) continue;
    const prev = byId.get(work.workId);
    if (!prev || work.version > prev.version) byId.set(work.workId, work);
  }
  return [...byId.values()];
}

export const worksForQuestion = (works: TopicWork[], questionNumber: number) =>
  works.filter(work => work.questionNumbers.includes(questionNumber));

export const workButtonId = (work: Pick<TopicWork, 'workId' | 'version'>) =>
  `topic-work-btn-${workVersionKey(work)}`;

export function focusTopicWorkButton(work: Pick<TopicWork, 'workId' | 'version'>): void {
  const el = document.getElementById(workButtonId(work));
  if (!el) return;
  el.click();
  el.focus({ preventScroll: true });
  el.scrollIntoView?.({ block: 'center' });
}
