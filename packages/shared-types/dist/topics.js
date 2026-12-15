"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.topicReview = exports.topicSubmission = exports.topicScene = exports.topicWorkReference = exports.publicTopicQuestion = exports.topicQuestionTitle = exports.topicKey = void 0;
const zod_1 = require("zod");
// Stable app key. Scion paths are mutable, and issue numbers are repository-local.
exports.topicKey = zod_1.z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/);
exports.topicQuestionTitle = zod_1.z.string().trim().min(4).max(120)
    .refine(value => !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value), '请使用单行标题');
exports.publicTopicQuestion = zod_1.z.object({
    title: exports.topicQuestionTitle,
    confirmPublic: zod_1.z.literal(true),
    requestId: zod_1.z.string().uuid(),
}).strict();
// A published work can stand alone. Issue state, release status and editorial
// decisions are deliberately independent.
const workVersion = zod_1.z.object({
    topicKey: exports.topicKey,
    workId: zod_1.z.string().uuid(),
    version: zod_1.z.number().int().positive().safe(),
}).strict();
exports.topicWorkReference = workVersion.extend({
    questionNumbers: zod_1.z.array(zod_1.z.number().int().positive().safe()).max(20)
        .refine(values => new Set(values).size === values.length).default([]),
    derivedFrom: workVersion.optional(),
}).strict();
// All scene data is plain text. Never interpret an author's source as HTML or code.
exports.topicScene = zod_1.z.object({
    heading: zod_1.z.string().trim().min(1).max(100),
    text: zod_1.z.string().trim().min(1).max(2000),
}).strict();
exports.topicSubmission = zod_1.z.object({
    workId: zod_1.z.string().uuid(),
    baseVersion: zod_1.z.number().int().min(0).max(2147483646),
    requestId: zod_1.z.string().uuid(),
    title: zod_1.z.string().trim().min(1).max(120),
    byline: zod_1.z.string().trim().min(1).max(60),
    scenes: zod_1.z.array(exports.topicScene).min(1).max(20),
    allowRemix: zod_1.z.boolean(),
    questionNumbers: exports.topicWorkReference.shape.questionNumbers,
    derivedFrom: workVersion.optional(),
    confirmPublic: zod_1.z.literal(true),
}).strict();
exports.topicReview = zod_1.z.object({
    version: zod_1.z.number().int().positive().max(2147483647),
    decision: zod_1.z.enum(['publish', 'return']),
    note: zod_1.z.string().trim().max(500).default(''),
}).strict().refine(v => v.decision !== 'return' || v.note.length > 0);
