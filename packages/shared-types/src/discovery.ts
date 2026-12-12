import { z } from 'zod';

export const DISCOVERY_KEY = 'home.discovery';
export const discoveryKinds = ['project', 'event', 'ranking', 'mentor', 'alliance', 'company', 'fund'] as const;

// CMS entries are public. Keep links out of private app areas and avoid ambiguous browser URL parsing.
const destination = z.string().trim().max(1024).refine(value => {
  if (/[\s\\\x00-\x1f\x7f]/.test(value)) return false;
  if (/^\/(?:courses|hackathons|degrees|instructors|enterprise)(?:[/?#]|$)/.test(value)) {
    return !/(?:^|\/)(?:\.|%2e){1,2}(?:\/|[?#]|$)/i.test(value);
  }
  return /^https:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#]|$)/i.test(value) && z.string().url().safeParse(value).success;
}, '请填写公开站内路径或 HTTPS 链接');

export const discoveryEntry = z.object({
  kind: z.enum(discoveryKinds),
  title: z.string().trim().min(1, '请填写标题').max(80),
  summary: z.string().trim().min(1, '请填写介绍').max(240),
  href: destination,
  topic: z.string().trim().max(40).optional(),
  startsAt: z.string().datetime({ offset: true }).optional(),
  expiresAt: z.string().datetime({ offset: true }).optional(),
}).strict().superRefine((item, ctx) => {
  if (item.kind === 'event' && !item.startsAt) {
    ctx.addIssue({ code: 'custom', message: '请选择活动时间', path: ['startsAt'] });
  }
});
export const discoveryList = z.array(discoveryEntry).max(60, '最多发布 60 条内容');
export type DiscoveryEntry = z.infer<typeof discoveryEntry>;
