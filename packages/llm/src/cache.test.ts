import { describe, expect, test } from 'vitest';
import { buildCacheKey, normalizeInput } from './cache';

const base = { task: 'tender.summarize', promptVersion: 'v1', model: 'm1', input: { a: 'x', b: 'y' } };

describe('buildCacheKey', () => {
  test('is a sha256 hex digest', () => {
    expect(buildCacheKey(base)).toMatch(/^[0-9a-f]{64}$/);
  });

  test('ignores object key order', () => {
    expect(buildCacheKey({ ...base, input: { b: 'y', a: 'x' } })).toBe(buildCacheKey(base));
  });

  test('ignores whitespace differences and surrounding space', () => {
    const a = buildCacheKey({ ...base, input: { a: 'hello   world\n', b: 'y' } });
    const b = buildCacheKey({ ...base, input: { a: ' hello world', b: 'y' } });
    expect(a).toBe(b);
  });

  test('treats composed and decomposed unicode as equal', () => {
    const composed = buildCacheKey({ ...base, input: 'café' });
    const decomposed = buildCacheKey({ ...base, input: 'café' });
    expect(composed).toBe(decomposed);
  });

  test('drops undefined fields', () => {
    expect(buildCacheKey({ ...base, input: { a: 'x', b: 'y', c: undefined } })).toBe(buildCacheKey(base));
  });

  test.each([
    ['task', { task: 'other' }],
    ['prompt version', { promptVersion: 'v2' }],
    ['model', { model: 'm2' }],
    ['input', { input: { a: 'x', b: 'z' } }],
    ['prompt body hash', { promptHash: 'p2' }],
    ['schema hash', { schemaHash: 's2' }],
  ])('changes when the %s changes', (_label, override) => {
    expect(buildCacheKey({ ...base, ...override })).not.toBe(buildCacheKey(base));
  });

  test('keeps array order significant', () => {
    expect(normalizeInput(['a', 'b'])).not.toEqual(normalizeInput(['b', 'a']));
  });
});
