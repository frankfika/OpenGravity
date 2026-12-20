import { describe, expect, it } from 'vitest';
import { parseExplainer } from '@secondplanet/shared-types';
import example from '../../../../../packages/shared-types/fixtures/explainer-v1.json';
import invalid from '../../../../../packages/shared-types/fixtures/explainer-invalid.json';

describe('og-explainer/1', () => {
  it('reads the three-page interchange fixture and respects UTF-16 limits', () => {
    expect(parseExplainer(JSON.stringify(example))).toEqual(example);
    const scene = { heading: '🔍'.repeat(50), text: '😀'.repeat(1000) };
    const file = { ...example, title: '📚'.repeat(60), scenes: Array(20).fill(scene) };
    expect(parseExplainer(JSON.stringify(file))).toEqual(file);
    for (const bad of [
      { ...file, title: file.title + 'a' },
      { ...file, scenes: [...file.scenes, scene] },
      { ...file, scenes: [{ ...scene, text: scene.text + 'a' }] },
      { ...file, scenes: [{ ...scene, heading: scene.heading + 'a' }] },
      { ...file, scenes: [] }, { ...file, title: '  ' }, { ...file, title: '\ud800' },
    ]) expect(() => parseExplainer(JSON.stringify(bad))).toThrow();
  });

  it('ignores punctuation inside text and rejects malformed or ambiguous files', () => {
    const title = '"text": "☕", : { \\ \n \\u0074itle';
    expect(parseExplainer(JSON.stringify({ ...example, title }))).toMatchObject({ title });
    for (const source of [...invalid, '{', 'null', '[]', '{}', '{"__proto__":1}']) {
      expect(() => parseExplainer(source)).toThrow();
    }
    for (const field of ['workId', 'baseVersion', 'requestId', 'byline', 'derivedFrom', 'questionNumbers',
      'allowRemix', 'confirmPublic', 'token', 'project', 'path', 'sources']) {
      expect(() => parseExplainer(JSON.stringify({ ...example, [field]: true }))).toThrow();
    }
  });
});
