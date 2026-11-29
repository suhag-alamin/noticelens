import { describe, expect, it } from 'vitest';
import {
  EMBEDDING_DIMENSIONS,
  chunkSearchQuery,
  profileVersionSearchQuery,
  toVectorLiteral,
} from './vector';

const embedding = Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => i / 1000);

describe('toVectorLiteral', () => {
  it('formats a 384 dimension embedding as a pgvector literal', () => {
    const literal = toVectorLiteral(embedding);

    expect(literal.startsWith('[0,0.001,0.002')).toBe(true);
    expect(literal.endsWith(']')).toBe(true);
    expect(literal.split(',')).toHaveLength(EMBEDDING_DIMENSIONS);
  });

  it('rejects the wrong dimension', () => {
    expect(() => toVectorLiteral([1, 2, 3])).toThrow();
  });

  it('rejects non finite numbers', () => {
    const bad = [...embedding];
    bad[10] = Number.NaN;

    expect(() => toVectorLiteral(bad)).toThrow();
    expect(() => toVectorLiteral(embedding.map(() => Number.POSITIVE_INFINITY))).toThrow();
  });
});

describe('query builders', () => {
  it('binds caller values as parameters for chunk search', () => {
    const query = chunkSearchQuery({ embedding, limit: 5, tenderVersionId: 'abc' });

    expect(query.sql).not.toContain('abc');
    expect(query.sql).not.toContain('0.001');
    expect(query.values).toContain('abc');
    expect(query.values).toContain(5);
    expect(query.values.some((v) => typeof v === 'string' && v.startsWith('[0,0.001'))).toBe(true);
  });

  it('omits the version filter when none is given', () => {
    const query = chunkSearchQuery({ embedding, limit: 3 });

    expect(query.sql).not.toContain('tender_version_id = ');
  });

  it('rejects a non positive or oversized limit', () => {
    expect(() => chunkSearchQuery({ embedding, limit: 0 })).toThrow();
    expect(() => chunkSearchQuery({ embedding, limit: 1_000 })).toThrow();
    expect(() => profileVersionSearchQuery({ embedding, limit: -1 })).toThrow();
  });

  it('joins profile versions through company profiles', () => {
    const query = profileVersionSearchQuery({ embedding, limit: 5 });

    expect(query.sql).toContain('company_profiles');
    expect(query.sql).toContain('<=>');
  });
});
