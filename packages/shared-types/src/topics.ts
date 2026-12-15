import { z } from 'zod';

// Stable app key. Scion paths are mutable, and issue numbers are repository-local.
export const topicKey = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/);
export const topicQuestionTitle = z.string().trim().min(4).max(120)
  .refine(value => !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value), '请使用单行标题');

export const publicTopicQuestion = z.object({
  title: topicQuestionTitle,
  confirmPublic: z.literal(true),
  requestId: z.string().uuid(),
}).strict();

export type PublicTopicQuestion = z.infer<typeof publicTopicQuestion>;

export interface TopicSummary {
  key: string;
  name: string;
  repository: string;
  allowQuestions: boolean;
  allowWorks?: boolean;
}

export interface TopicQuestion {
  topicKey: string;
  number: number;
  title: string;
  state: 'open' | 'closed';
}

export interface TopicQuestions {
  questions: TopicQuestion[];
  hasMore: boolean;
}

// A published work can stand alone. Issue state, release status and editorial
// decisions are deliberately independent.
const workVersion = z.object({
  topicKey,
  workId: z.string().uuid(),
  version: z.number().int().positive().safe(),
}).strict();

export const topicWorkReference = workVersion.extend({
  questionNumbers: z.array(z.number().int().positive().safe()).max(20)
    .refine(values => new Set(values).size === values.length).default([]),
  derivedFrom: workVersion.optional(),
}).strict();

export type TopicWorkReference = z.infer<typeof topicWorkReference>;

// All scene data is plain text. Never interpret an author's source as HTML or code.
export const topicScene = z.object({
  heading: z.string().trim().min(1).max(100),
  text: z.string().trim().min(1).max(2000),
}).strict();
export type TopicScene = z.infer<typeof topicScene>;

export const topicSubmission = z.object({
  workId: z.string().uuid(),
  baseVersion: z.number().int().min(0).max(2147483646),
  requestId: z.string().uuid(),
  title: z.string().trim().min(1).max(120),
  byline: z.string().trim().min(1).max(60),
  scenes: z.array(topicScene).min(1).max(20),
  allowRemix: z.boolean(),
  questionNumbers: topicWorkReference.shape.questionNumbers,
  derivedFrom: workVersion.optional(),
  confirmPublic: z.literal(true),
}).strict();
export type TopicSubmission = z.infer<typeof topicSubmission>;
export const topicReview = z.object({
  version: z.number().int().positive().max(2147483647),
  decision: z.enum(['publish', 'return']),
  note: z.string().trim().max(500).default(''),
}).strict().refine(v => v.decision !== 'return' || v.note.length > 0);
export type TopicReview = z.infer<typeof topicReview>;

export interface TopicWork extends TopicWorkReference {
  title: string;
  byline: string;
  scenes: TopicScene[];
  allowRemix: boolean;
  sourceByline?: string;
  status: 'pending' | 'returned' | 'failed' | 'published';
  reviewNote?: string;
}
