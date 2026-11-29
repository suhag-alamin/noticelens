import { describe, expect, it } from 'vitest';
import { fakeEmbedding } from './fake-embedding';
import { EMBEDDING_DIMENSIONS } from './vector';

describe('fakeEmbedding', () => {
  it('is deterministic per key', () => {
    expect(fakeEmbedding('a')).toEqual(fakeEmbedding('a'));
    expect(fakeEmbedding('a')).not.toEqual(fakeEmbedding('b'));
  });

  it('returns a unit vector with the expected dimension', () => {
    const vector = fakeEmbedding('tender-1');
    const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));

    expect(vector).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(norm).toBeCloseTo(1, 4);
  });
});
