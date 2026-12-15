import { describe, it, expect } from 'vitest';
import type { MyHackathonRegistration } from '@secondplanet/shared-types';
import { nextAction } from './nextAction';

const now = Date.parse('2026-12-01T10:00:00Z');
const course = {
  id: '1',
  title: '第一课',
  progress: 42,
  kind: 'platform' as const,
  lastAccessedAt: null,
  continueHref: '/dashboard/learning/c1/lessons/l1',
};
const row: MyHackathonRegistration = {
  id: 'r',
  hackathonId: 'h',
  status: 'registered',
  reviewStatus: 'pending',
  registeredAt: new Date(now),
  submissionState: 'draft',
  hackathon: {
    id: 'h',
    title: '比赛',
    status: 'active',
    startDate: new Date(now),
    endDate: new Date(now + 86400000),
  },
};
describe('nextAction', () => {
  it('优先临期草稿，已提交、截止、远期、未知状态均不打断学习', () => {
    expect(nextAction([row], [course], now)?.label).toBe('继续编辑草稿');
    for (const registration of [
      { ...row, submissionState: 'submitted' as const },
      { ...row, submissionState: undefined },
      { ...row, hackathon: { ...row.hackathon, submissionDeadline: new Date(now - 1) } },
      { ...row, hackathon: { ...row.hackathon, endDate: new Date(now + 86400000 * 4) } },
    ]) {
      expect(nextAction([registration], [course], now)?.href).toBe(course.continueHref);
    }
  });
  it('完成的课程、已取消的报名和结束的比赛不进入下一步', () => {
    expect(
      nextAction([{ ...row, status: 'cancelled' }], [{ ...course, progress: 100 }], now),
    ).toBeUndefined();
    expect(nextAction([row], [], now + 86400001)).toBeUndefined();
    expect(nextAction([{ ...row, submissionState: 'submitted' }], [], now)?.label).toBe('查看已提交作品');
  });
});
