import { z } from 'zod';
export declare const DISCOVERY_KEY = "home.discovery";
export declare const discoveryKinds: readonly ["project", "event", "ranking", "mentor", "alliance", "company", "fund"];
export declare const DISCOVERY_MAX_BYTES: number;
export declare const discoveryPath: (kind: string, id: string) => string;
export declare const discoveryEntry: z.ZodEffects<z.ZodObject<{
    kind: z.ZodEnum<["project", "event", "ranking", "mentor", "alliance", "company", "fund"]>;
    title: z.ZodString;
    summary: z.ZodString;
    href: z.ZodUnion<[z.ZodLiteral<"">, z.ZodEffects<z.ZodString, string, string>]>;
    articleId: z.ZodOptional<z.ZodString>;
    body: z.ZodOptional<z.ZodString>;
    topic: z.ZodOptional<z.ZodString>;
    startsAt: z.ZodOptional<z.ZodString>;
    expiresAt: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    title: string;
    summary: string;
    kind: "project" | "event" | "ranking" | "mentor" | "alliance" | "company" | "fund";
    href: string;
    articleId?: string | undefined;
    body?: string | undefined;
    topic?: string | undefined;
    startsAt?: string | undefined;
    expiresAt?: string | undefined;
}, {
    title: string;
    summary: string;
    kind: "project" | "event" | "ranking" | "mentor" | "alliance" | "company" | "fund";
    href: string;
    articleId?: string | undefined;
    body?: string | undefined;
    topic?: string | undefined;
    startsAt?: string | undefined;
    expiresAt?: string | undefined;
}>, {
    title: string;
    summary: string;
    kind: "project" | "event" | "ranking" | "mentor" | "alliance" | "company" | "fund";
    href: string;
    articleId?: string | undefined;
    body?: string | undefined;
    topic?: string | undefined;
    startsAt?: string | undefined;
    expiresAt?: string | undefined;
}, {
    title: string;
    summary: string;
    kind: "project" | "event" | "ranking" | "mentor" | "alliance" | "company" | "fund";
    href: string;
    articleId?: string | undefined;
    body?: string | undefined;
    topic?: string | undefined;
    startsAt?: string | undefined;
    expiresAt?: string | undefined;
}>;
export declare const discoveryList: z.ZodEffects<z.ZodArray<z.ZodEffects<z.ZodObject<{
    kind: z.ZodEnum<["project", "event", "ranking", "mentor", "alliance", "company", "fund"]>;
    title: z.ZodString;
    summary: z.ZodString;
    href: z.ZodUnion<[z.ZodLiteral<"">, z.ZodEffects<z.ZodString, string, string>]>;
    articleId: z.ZodOptional<z.ZodString>;
    body: z.ZodOptional<z.ZodString>;
    topic: z.ZodOptional<z.ZodString>;
    startsAt: z.ZodOptional<z.ZodString>;
    expiresAt: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    title: string;
    summary: string;
    kind: "project" | "event" | "ranking" | "mentor" | "alliance" | "company" | "fund";
    href: string;
    articleId?: string | undefined;
    body?: string | undefined;
    topic?: string | undefined;
    startsAt?: string | undefined;
    expiresAt?: string | undefined;
}, {
    title: string;
    summary: string;
    kind: "project" | "event" | "ranking" | "mentor" | "alliance" | "company" | "fund";
    href: string;
    articleId?: string | undefined;
    body?: string | undefined;
    topic?: string | undefined;
    startsAt?: string | undefined;
    expiresAt?: string | undefined;
}>, {
    title: string;
    summary: string;
    kind: "project" | "event" | "ranking" | "mentor" | "alliance" | "company" | "fund";
    href: string;
    articleId?: string | undefined;
    body?: string | undefined;
    topic?: string | undefined;
    startsAt?: string | undefined;
    expiresAt?: string | undefined;
}, {
    title: string;
    summary: string;
    kind: "project" | "event" | "ranking" | "mentor" | "alliance" | "company" | "fund";
    href: string;
    articleId?: string | undefined;
    body?: string | undefined;
    topic?: string | undefined;
    startsAt?: string | undefined;
    expiresAt?: string | undefined;
}>, "many">, {
    title: string;
    summary: string;
    kind: "project" | "event" | "ranking" | "mentor" | "alliance" | "company" | "fund";
    href: string;
    articleId?: string | undefined;
    body?: string | undefined;
    topic?: string | undefined;
    startsAt?: string | undefined;
    expiresAt?: string | undefined;
}[], {
    title: string;
    summary: string;
    kind: "project" | "event" | "ranking" | "mentor" | "alliance" | "company" | "fund";
    href: string;
    articleId?: string | undefined;
    body?: string | undefined;
    topic?: string | undefined;
    startsAt?: string | undefined;
    expiresAt?: string | undefined;
}[]>;
export type DiscoveryEntry = z.infer<typeof discoveryEntry>;
//# sourceMappingURL=discovery.d.ts.map