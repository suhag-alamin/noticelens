import { describe, expect, it } from 'vitest';
import {
  EMBEDDING_DIMENSIONS,
  buildKeywordTsQuery,
  matchCandidatesQuery,
  matchInputsQuery,
} from './index';

const embedding = Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => i / 1000);
const filter = { countries: ['DE', 'AT'], minValueCents: 1_000, maxValueCents: 9_000_000 };
const limits = { vectorLimit: 200, keywordLimit: 200, candidateCap: 400, rrfK: 60 };

describe('buildKeywordTsQuery', () => {
  it('ORs the distinct words of all terms', () => {
    expect(buildKeywordTsQuery(['Web development', 'Next.js', 'Web design'])).toBe(
      "'web' | 'development' | 'next' | 'design'",
    );
  });

  it('strips tsquery syntax and quotes', () => {
    const query = buildKeywordTsQuery(["a'; drop table x; --", '!(foo & bar | baz):*', '<->']);
    expect(query).not.toMatch(/[;!():*&<>]/);
    expect(query).not.toContain('drop table x;');
    expect(query.replace(/'[\p{L}\p{N}]+'/gu, '')).toMatch(/^[\s|]*$/);
  });

  it('keeps non latin letters and drops words shorter than three letters', () => {
    expect(buildKeywordTsQuery(['Straßenbau', 'it', 'bi'])).toBe("'straßenbau'");
  });

  it('returns an empty string when nothing is usable', () => {
    expect(buildKeywordTsQuery([])).toBe('');
    expect(buildKeywordTsQuery(['', '  ', '---'])).toBe('');
  });

  it('caps the number of words', () => {
    const many = Array.from({ length: 100 }, (_, i) => `term${i} alpha`);
    expect(buildKeywordTsQuery(many).split(' | ')).toHaveLength(60);
  });
});

describe('match query builders', () => {
  it('binds every caller value as a parameter', () => {
    const query = matchCandidatesQuery({ embedding, tsQuery: "'web'", ...filter, ...limits });
    expect(query.sql).not.toContain("'web'");
    expect(query.sql).not.toContain('0.001');
    expect(query.values).toContain("'web'");
    expect(query.values).toContainEqual(['DE', 'AT']);
  });

  it('omits the keyword branch without a tsquery', () => {
    const query = matchCandidatesQuery({ embedding, tsQuery: '', ...filter, ...limits });
    expect(query.sql).not.toContain('to_tsquery');
  });

  it('fuses with reciprocal rank and orders deterministically', () => {
    const query = matchCandidatesQuery({ embedding, tsQuery: "'web'", ...filter, ...limits });
    expect(query.sql).toContain('<=>');
    expect(query.sql).toContain('ts_rank_cd');
    expect(query.sql).toMatch(/order by rrf desc, /);
  });

  it('rejects out of range limits and bad embeddings', () => {
    expect(() =>
      matchCandidatesQuery({ embedding, tsQuery: '', ...filter, ...limits, vectorLimit: 0 }),
    ).toThrow();
    expect(() =>
      matchCandidatesQuery({ embedding: [1], tsQuery: '', ...filter, ...limits }),
    ).toThrow();
    expect(() =>
      matchInputsQuery({
        embedding,
        tsQuery: '',
        tenderVersionId: 'not-a-uuid',
        ...filter,
      }),
    ).toThrow();
  });
});
