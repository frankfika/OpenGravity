import { z } from 'zod';
export declare const EXPLAINER_MAX_BYTES: number;
export declare const explainerFile: z.ZodObject<{
    format: z.ZodLiteral<"og-explainer/1">;
    title: z.ZodString;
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
}, "strict", z.ZodTypeAny, {
    title: string;
    scenes: {
        heading: string;
        text: string;
    }[];
    format: "og-explainer/1";
}, {
    title: string;
    scenes: {
        heading: string;
        text: string;
    }[];
    format: "og-explainer/1";
}>;
export type ExplainerFile = z.infer<typeof explainerFile>;
export declare function parseExplainer(source: string): ExplainerFile;
export declare function validateExplainer(value: unknown): ExplainerFile;
//# sourceMappingURL=explainer.d.ts.map