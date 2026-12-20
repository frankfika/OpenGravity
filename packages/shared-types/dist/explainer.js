"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.explainerFile = exports.EXPLAINER_MAX_BYTES = void 0;
exports.parseExplainer = parseExplainer;
exports.validateExplainer = validateExplainer;
const zod_1 = require("zod");
const topics_1 = require("./topics");
exports.EXPLAINER_MAX_BYTES = 256 * 1024;
exports.explainerFile = zod_1.z.object({
    format: zod_1.z.literal('og-explainer/1'),
    title: topics_1.topicSubmission.shape.title,
    scenes: topics_1.topicSubmission.shape.scenes,
}).strict();
// JSON.parse silently overwrites duplicate keys. After syntax validation, count
// every member separator outside strings, including escaped spellings of keys.
// The strict v1 shape has exactly three members plus two per scene.
function parseExplainer(source) {
    let value;
    try {
        value = JSON.parse(source);
    }
    catch {
        throw new Error('JSON 格式错误，请重新导出讲解。');
    }
    const file = validateExplainer(value);
    let members = 0;
    for (const token of source.matchAll(/"(?:[^"\\]|\\.)*"|:/g)) {
        if (token[0] === ':')
            members++;
    }
    if (members !== 3 + file.scenes.length * 2)
        throw new Error('讲解含有重复字段，请重新导出。');
    return file;
}
function validateExplainer(value) {
    const parsed = exports.explainerFile.safeParse(value);
    if (!parsed.success) {
        const issue = parsed.error.issues[0];
        if (issue.code === 'unrecognized_keys')
            throw new Error('讲解含有额外字段，请仅导入原创讲解。');
        if (issue.path[0] === 'format')
            throw new Error('仅支持 og-explainer/1 格式。');
        if (issue.path[0] === 'title')
            throw new Error('讲解标题需要 1–120 个字符。');
        if (typeof issue.path[1] === 'number') {
            throw new Error('第 ' + (issue.path[1] + 1) + ' 页需要 1–100 字的小标题和 1–2000 字的正文。');
        }
        throw new Error('请选择含 1–20 页场景的原创讲解。');
    }
    const file = parsed.data;
    // Escaped lone surrogates survive UTF-8 decoding and JSON.parse.
    if ([file.title, ...file.scenes.flatMap(s => [s.heading, s.text])].some(s => /[\uD800-\uDFFF]/u.test(s))) {
        throw new Error('讲解含有损坏的 Unicode 字符。');
    }
    return file;
}
