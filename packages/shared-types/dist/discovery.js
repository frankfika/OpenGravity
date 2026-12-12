"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.discoveryList = exports.discoveryEntry = exports.discoveryKinds = exports.DISCOVERY_KEY = void 0;
const zod_1 = require("zod");
exports.DISCOVERY_KEY = 'home.discovery';
exports.discoveryKinds = ['project', 'event', 'ranking', 'mentor', 'alliance', 'company', 'fund'];
// CMS entries are public. Keep links out of private app areas and avoid ambiguous browser URL parsing.
const destination = zod_1.z.string().trim().max(1024).refine(value => {
    if (/[\s\\\x00-\x1f\x7f]/.test(value))
        return false;
    if (/^\/(?:courses|hackathons|degrees|instructors|enterprise)(?:[/?#]|$)/.test(value)) {
        return !/(?:^|\/)(?:\.|%2e){1,2}(?:\/|[?#]|$)/i.test(value);
    }
    return /^https:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#]|$)/i.test(value) && zod_1.z.string().url().safeParse(value).success;
}, '请填写公开站内路径或 HTTPS 链接');
exports.discoveryEntry = zod_1.z.object({
    kind: zod_1.z.enum(exports.discoveryKinds),
    title: zod_1.z.string().trim().min(1, '请填写标题').max(80),
    summary: zod_1.z.string().trim().min(1, '请填写介绍').max(240),
    href: destination,
    topic: zod_1.z.string().trim().max(40).optional(),
    startsAt: zod_1.z.string().datetime({ offset: true }).optional(),
    expiresAt: zod_1.z.string().datetime({ offset: true }).optional(),
}).strict().superRefine((item, ctx) => {
    if (item.kind === 'event' && !item.startsAt) {
        ctx.addIssue({ code: 'custom', message: '请选择活动时间', path: ['startsAt'] });
    }
});
exports.discoveryList = zod_1.z.array(exports.discoveryEntry).max(60, '最多发布 60 条内容');
