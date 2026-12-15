"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.discoveryList = exports.discoveryEntry = exports.discoveryPath = exports.DISCOVERY_MAX_BYTES = exports.discoveryKinds = exports.DISCOVERY_KEY = void 0;
const zod_1 = require("zod");
exports.DISCOVERY_KEY = 'home.discovery';
exports.discoveryKinds = ['project', 'event', 'ranking', 'mentor', 'alliance', 'company', 'fund'];
// CMS entries are public. Keep links out of private app areas and avoid ambiguous browser URL parsing.
exports.DISCOVERY_MAX_BYTES = 768 * 1024;
const discoveryPath = (kind, id) => '/discover/' + kind + '/' + id;
exports.discoveryPath = discoveryPath;
const destination = zod_1.z.string().trim().max(1024).refine(value => {
    if (/[\s\\\x00-\x1f\x7f]/.test(value))
        return false;
    if (/^\/discover\/[a-z]+\/[0-9a-f-]{36}$/.test(value))
        return true;
    if (/^\/(?:courses|hackathons|degrees|instructors|enterprise)(?:[/?#]|$)/.test(value)) {
        return !/(?:^|\/)(?:\.|%2e){1,2}(?:\/|[?#]|$)/i.test(value);
    }
    return /^https:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#]|$)/i.test(value) && zod_1.z.string().url().safeParse(value).success;
}, '请填写公开站内路径或 HTTPS 链接');
exports.discoveryEntry = zod_1.z.object({
    kind: zod_1.z.enum(exports.discoveryKinds),
    title: zod_1.z.string().trim().min(1, '请填写标题').max(80),
    summary: zod_1.z.string().trim().min(1, '请填写介绍').max(240),
    href: zod_1.z.union([zod_1.z.literal(''), destination]),
    articleId: zod_1.z.string().uuid().optional(),
    body: zod_1.z.string().trim().min(1).max(65535).optional(),
    topic: zod_1.z.string().trim().max(40).optional(),
    startsAt: zod_1.z.string().datetime({ offset: true }).optional(),
    expiresAt: zod_1.z.string().datetime({ offset: true }).optional(),
}).strict().superRefine((item, ctx) => {
    if (!item.href && !item.body) {
        ctx.addIssue({ code: 'custom', message: '请填写正文或公开链接', path: ['href'] });
    }
    if (Boolean(item.body) !== Boolean(item.articleId)) {
        ctx.addIssue({ code: 'custom', message: '正文与详情地址必须同时存在', path: ['body'] });
    }
    if (item.kind === 'event' && !item.startsAt) {
        ctx.addIssue({ code: 'custom', message: '请选择活动时间', path: ['startsAt'] });
    }
});
exports.discoveryList = zod_1.z.array(exports.discoveryEntry).max(60, '最多发布 60 条内容').refine(rows => {
    const ids = rows.flatMap(row => row.articleId ? [row.articleId] : []);
    return ids.length === new Set(ids).size;
}, '内容地址重复，请重新添加');
