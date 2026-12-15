import { z } from 'zod';
export declare const topicKey: z.ZodString;
export declare const topicQuestionTitle: z.ZodEffects<z.ZodString, string, string>;
export declare const publicTopicQuestion: z.ZodObject<{
    title: z.ZodEffects<z.ZodString, string, string>;
    confirmPublic: z.ZodLiteral<true>;
    requestId: z.ZodString;
}, "strict", z.ZodTypeAny, {
    title: string;
    confirmPublic: true;
    requestId: string;
}, {
    title: string;
    confirmPublic: true;
    requestId: string;
}>;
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
export declare const topicWorkReference: z.ZodObject<{
    topicKey: z.ZodString;
    workId: z.ZodString;
    version: z.ZodNumber;
} & {
    questionNumbers: z.ZodDefault<z.ZodEffects<z.ZodArray<z.ZodNumber, "many">, number[], number[]>>;
    derivedFrom: z.ZodOptional<z.ZodObject<{
        topicKey: z.ZodString;
        workId: z.ZodString;
        version: z.ZodNumber;
    }, "strict", z.ZodTypeAny, {
        topicKey: string;
        workId: string;
        version: number;
    }, {
        topicKey: string;
        workId: string;
        version: number;
    }>>;
}, "strict", z.ZodTypeAny, {
    topicKey: string;
    workId: string;
    version: number;
    questionNumbers: number[];
    derivedFrom?: {
        topicKey: string;
        workId: string;
        version: number;
    } | undefined;
}, {
    topicKey: string;
    workId: string;
    version: number;
    questionNumbers?: number[] | undefined;
    derivedFrom?: {
        topicKey: string;
        workId: string;
        version: number;
    } | undefined;
}>;
export type TopicWorkReference = z.infer<typeof topicWorkReference>;
export declare const topicScene: z.ZodObject<{
    heading: z.ZodString;
    text: z.ZodString;
}, "strict", z.ZodTypeAny, {
    heading: string;
    text: string;
}, {
    heading: string;
    text: string;
}>;
export type TopicScene = z.infer<typeof topicScene>;
export declare const topicSubmission: z.ZodObject<{
    workId: z.ZodString;
    baseVersion: z.ZodNumber;
    requestId: z.ZodString;
    title: z.ZodString;
    byline: z.ZodString;
    scenes: z.ZodArray<z.ZodObject<{
        heading: z.ZodString;
        text: z.ZodString;
    }, "strict", z.ZodTypeAny, {
        heading: string;
        text: string;
    }, {
        heading: string;
        text: string;
    }>, "many">;
    allowRemix: z.ZodBoolean;
    questionNumbers: z.ZodDefault<z.ZodEffects<z.ZodArray<z.ZodNumber, "many">, number[], number[]>>;
    derivedFrom: z.ZodOptional<z.ZodObject<{
        topicKey: z.ZodString;
        workId: z.ZodString;
        version: z.ZodNumber;
    }, "strict", z.ZodTypeAny, {
        topicKey: string;
        workId: string;
        version: number;
    }, {
        topicKey: string;
        workId: string;
        version: number;
    }>>;
    confirmPublic: z.ZodLiteral<true>;
}, "strict", z.ZodTypeAny, {
    title: string;
    confirmPublic: true;
    requestId: string;
    workId: string;
    questionNumbers: number[];
    baseVersion: number;
    byline: string;
    scenes: {
        heading: string;
        text: string;
    }[];
    allowRemix: boolean;
    derivedFrom?: {
        topicKey: string;
        workId: string;
        version: number;
    } | undefined;
}, {
    title: string;
    confirmPublic: true;
    requestId: string;
    workId: string;
    baseVersion: number;
    byline: string;
    scenes: {
        heading: string;
        text: string;
    }[];
    allowRemix: boolean;
    questionNumbers?: number[] | undefined;
    derivedFrom?: {
        topicKey: string;
        workId: string;
        version: number;
    } | undefined;
}>;
export type TopicSubmission = z.infer<typeof topicSubmission>;
export declare const topicReview: z.ZodEffects<z.ZodObject<{
    version: z.ZodNumber;
    decision: z.ZodEnum<["publish", "return"]>;
    note: z.ZodDefault<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    version: number;
    decision: "publish" | "return";
    note: string;
}, {
    version: number;
    decision: "publish" | "return";
    note?: string | undefined;
}>, {
    version: number;
    decision: "publish" | "return";
    note: string;
}, {
    version: number;
    decision: "publish" | "return";
    note?: string | undefined;
}>;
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
//# sourceMappingURL=topics.d.ts.map