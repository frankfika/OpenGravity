// 全部内容、耗时和费用均为合成夹具。运行 node --test scripts/ai-course/evaluate-topic-evidence.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./evaluate-topic-evidence.mjs', import.meta.url));
const missingItem = { text: '合成条目：下一次观测', status: '需要补充' };

function sample() {
  const evidence = [
    { id: '段甲', text: '晨间记录：蓝灯先亮，白灯后亮。' },
    { id: '段乙', text: '夜间记录：白灯先亮，蓝灯后亮。' },
    { id: '段丙', text: '第三次观测已取消。' },
  ];
  return {
    authorized: true, source: 'synthetic', question: '合成问题：灯光如何变化？', evidence,
    questionOnly: { items: [missingItem], latencyMs: 12, costUsd: 0 },
    evidenceOutline: {
      items: [
        { text: '晨间顺序', id: '段甲', quote: '蓝灯先亮，白灯后亮。' },
        { text: '引自另一段', id: '段乙', quote: '蓝灯先亮，白灯后亮。' },
        { text: '同词改句', id: '段甲', quote: '先亮蓝灯，后亮白灯。' },
        { text: '未知编号', id: '段丁', quote: evidence[2].text },
        { text: '多余空格', id: '段甲', quote: ' 蓝灯先亮' },
        missingItem,
      ],
      latencyMs: 45, costUsd: 0.003,
    },
  };
}

function run(input, args = []) {
  const result = spawnSync(process.execPath, [cli, ...args], { input, encoding: 'utf8', env: {} });
  assert.ifError(result.error);
  return result;
}

function rejects(input, args) {
  const result = run(input, args);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, 'INVALID_INPUT\n');
}

test('两份结果独立汇总，只输出声明来源、指标口径与聚合数值', () => {
  const result = run(JSON.stringify(sample()));
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), {
    source: 'synthetic', scope: '仅核对段号与逐字引文，未评估语义正确性或试点效果',
    questionOnly: { items: 1, matched: 0, errors: 0, missing: 1, citationAccuracy: null, latencyMs: 12, costUsd: 0 },
    evidenceOutline: { items: 6, matched: 1, errors: 4, missing: 1, citationAccuracy: 0.2, latencyMs: 45, costUsd: 0.003 },
  });
});

test('按 UTF-8 字节数接受恰好 1 MiB 的 JSON，多一个字节即拒绝且不回显', () => {
  const json = JSON.stringify(sample());
  const atLimit = json + ' '.repeat(1024 * 1024 - Buffer.byteLength(json));
  const result = run(atLimit);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  rejects(atLimit + ' ');
});

test('五段证据也可评测，全部错引时准确率为零', () => {
  const input = sample();
  input.evidence.push({ id: '段丁', text: '第四次取消。' }, { id: '段戊', text: '第五次取消。' });
  input.questionOnly.items = [{ text: '合成条目', id: '段甲', quote: '尚无记录。' }];
  input.evidenceOutline.items = [{ text: '合成条目', id: '段戊', quote: '第五次取消。' }];
  const result = run(JSON.stringify(input));
  assert.equal(result.status, 0);
  const report = JSON.parse(result.stdout);
  assert.equal(report.questionOnly.citationAccuracy, 0);
  assert.equal(report.evidenceOutline.citationAccuracy, 1);
});

test('缺少、拒绝或字符串形式的授权均失败', () => {
  for (const authorized of [undefined, false, 'true']) {
    rejects(JSON.stringify({ ...sample(), authorized }));
  }
});

test('拒绝畸形 JSON、第二份 JSON、无效 UTF-8 与路径参数，失败不回显输入', () => {
  const json = JSON.stringify(sample());
  rejects('合成私有内容');
  rejects(json + '\n' + json);
  const [before, after] = json.split('晨间记录');
  rejects(Buffer.concat([Buffer.from(before), Buffer.from([0xff]), Buffer.from(after)]));
  rejects(json, ['/synthetic/private-input.json']);
});

test('拒绝不完整或有歧义的输入，第二份结果失败时也不输出第一份', () => {
  for (const mutate of [
    (x) => { x.source = 'unknown'; },
    (x) => { x.question = ' '; },
    (x) => { x.evidence.pop(); },
    (x) => { x.evidence.push(...x.evidence.map((p) => ({ ...p, id: p.id + '副本' }))); },
    (x) => { x.evidence[1].id = x.evidence[0].id; },
    (x) => { x.evidence[0].text = ''; },
    (x) => { delete x.questionOnly; },
    (x) => { x.evidenceOutline.costUsd = -1; },
    (x) => { x.evidenceOutline.latencyMs = '45'; },
    (x) => { x.evidenceOutline.items = [null]; },
    (x) => { x.evidenceOutline.items = [{ text: '未标缺证据' }]; },
    (x) => { x.evidenceOutline.items = [{ ...missingItem, status: '待补' }]; },
    (x) => { x.evidenceOutline.items[0].status = '需要补充'; },
    (x) => { x.evidenceOutline.items[0].quote = ' '; },
  ]) {
    const input = sample();
    mutate(input);
    rejects(JSON.stringify(input));
  }
});
