import type { MyHackathonRegistration } from '@secondplanet/shared-types';
import type { LearningHomeItem } from '../ai-courses/aiCourses.types';

export function participation(row: MyHackathonRegistration, now: number) {
  const h = row.hackathon;
  const deadline = Math.min(
    new Date(h.endDate).getTime(),
    new Date(h.submissionDeadline || h.endDate).getTime(),
  );
  const open =
    ['active', 'upcoming'].includes(h.status) &&
    row.status !== 'cancelled' &&
    h.submissionConfig?.enabled !== false &&
    deadline >= now;
  const pending = open && (row.submissionState === 'none' || row.submissionState === 'draft');
  const label = pending
    ? row.submissionState === 'draft'
      ? '继续编辑草稿'
      : '准备参赛作品'
    : row.submissionState === 'submitted'
      ? '查看已提交作品'
      : '查看参赛进度';
  return {
    title: h.title,
    label,
    deadline,
    pending,
    href: `/hackathons/${row.hackathonId}?tab=participation`,
  };
}

export function nextAction(rows: MyHackathonRegistration[], courses: LearningHomeItem[], now: number) {
  const actions = rows
    .filter(
      (r) =>
        r.status !== 'cancelled' &&
        ['active', 'upcoming'].includes(r.hackathon.status) &&
        new Date(r.hackathon.endDate).getTime() > now,
    )
    .map((row) => participation(row, now))
    .sort((a, b) => a.deadline - b.deadline);
  const urgent = actions.find((a) => a.pending && a.deadline - now <= 72 * 3600_000);
  if (urgent) return urgent;
  const course = courses.find((c) => c.progress < 100 && c.continueHref);
  if (course) {
    return {
      label: course.progress || course.lastAccessedAt ? '继续学习' : '开始学习',
      title: course.title,
      href: course.continueHref,
      progress: Math.max(0, course.progress),
    };
  }
  return actions.find((a) => a.pending) ?? actions[0];
}
