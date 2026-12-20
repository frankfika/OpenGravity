/**
 * 用法：node scripts/ai-course/evaluate-topic-evidence.mjs，从 stdin 输入一份最多 1 MiB 的 UTF-8 JSON。
 * 根对象 {authorized:true, source:"synthetic"|"real", question, evidence, questionOnly, evidenceOutline}。
 * evidence 为 3–5 个 {id,text}，id 为唯一的非空字符串。两份结果共用题目与核对用原文。
 * 各结果为 {items,latencyMs,costUsd}；每条为 {text,id,quote} 或 {text,status:"需要补充"}。
 * 每条只计一次：指定段落内连续逐字引文为 matched，错引为 errors，显式待补为 missing。
 * citationAccuracy = matched / (matched + errors)，无引用时为 null。耗时和美元费用取自输入。
 * source 是输入方声明。命中仅表示引文可定位，语义正确性与试点效果均未评估。
 */
const MAX_INPUT_BYTES = 1024 * 1024;

function requireValid(condition) {
  if (!condition) throw new Error('INVALID_INPUT');
}

function hasFields(value, fields) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === fields.length
    && fields.every((key) => Object.hasOwn(value, key));
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function summarize(result, passages) {
  requireValid(hasFields(result, ['items', 'latencyMs', 'costUsd']));
  const { items, latencyMs, costUsd } = result;
  requireValid(Array.isArray(items) && items.length > 0);
  requireValid([latencyMs, costUsd].every((n) => Number.isFinite(n) && n >= 0));

  let matched = 0;
  let errors = 0;
  let missing = 0;
  for (const item of items) {
    requireValid(hasText(item?.text));
    if (hasFields(item, ['text', 'status']) && item.status === '需要补充') {
      missing++;
      continue;
    }
    requireValid(hasFields(item, ['text', 'id', 'quote']) && hasText(item.id) && hasText(item.quote));
    if (passages.get(item.id)?.includes(item.quote)) matched++;
    else errors++;
  }
  const cited = matched + errors;
  return {
    items: items.length, matched, errors, missing,
    citationAccuracy: cited === 0 ? null : matched / cited,
    latencyMs, costUsd,
  };
}

function evaluate(input) {
  requireValid(hasFields(input, ['authorized', 'source', 'question', 'evidence', 'questionOnly', 'evidenceOutline']));
  requireValid(input.authorized === true && ['synthetic', 'real'].includes(input.source));
  requireValid(hasText(input.question));
  const { evidence } = input;
  requireValid(Array.isArray(evidence) && evidence.length >= 3 && evidence.length <= 5);
  const passages = new Map();
  for (const passage of evidence) {
    requireValid(hasFields(passage, ['id', 'text']) && hasText(passage.id) && hasText(passage.text));
    requireValid(!passages.has(passage.id));
    passages.set(passage.id, passage.text);
  }
  return {
    source: input.source,
    scope: '仅核对段号与逐字引文，未评估语义正确性或试点效果',
    questionOnly: summarize(input.questionOnly, passages),
    evidenceOutline: summarize(input.evidenceOutline, passages),
  };
}

try {
  requireValid(process.argv.length === 2);
  const chunks = [];
  let bytesRead = 0;
  for await (const chunk of process.stdin) {
    bytesRead += chunk.length;
    requireValid(bytesRead <= MAX_INPUT_BYTES);
    chunks.push(chunk);
  }
  const json = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
  const report = evaluate(JSON.parse(json));
  process.stdout.write(JSON.stringify(report) + '\n');
} catch {
  process.stderr.write('INVALID_INPUT\n');
  process.exitCode = 1;
}
