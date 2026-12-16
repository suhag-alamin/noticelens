import { describe, expect, it } from 'vitest';
import { EMBEDDING_DIMENSIONS } from '@noticelens/db';
import { chatRetrievalQuery } from './chat-sql';

const embedding = new Array<number>(EMBEDDING_DIMENSIONS).fill(0.1);
const versionId = '0190f3c2-7a52-7d1e-8b0a-1c2d3e4f5a6b';

describe('chatRetrievalQuery', () => {
  it('restricts both legs to the tender version and binds the question as a parameter', () => {
    const query = chatRetrievalQuery({
      embedding,
      question: "x'; drop table tender_chunks;--",
      tenderVersionId: versionId,
      legLimit: 8,
      keep: 5,
    });
    expect(query.sql).not.toContain('drop table');
    expect(query.values).toContain("x'; drop table tender_chunks;--");
    expect(query.values).toContain(versionId);
    expect(query.sql.match(/tender_version_id = /g)?.length).toBe(1);
  });

  it('fuses with reciprocal rank fusion', () => {
    const query = chatRetrievalQuery({
      embedding,
      question: 'duration',
      tenderVersionId: versionId,
      legLimit: 8,
      keep: 5,
    });
    expect(query.values).toContain(60);
    expect(query.sql).toContain('full join');
  });

  it('rejects a bad version id, a wrong vector size and silly limits', () => {
    const ok = { embedding, question: 'q', tenderVersionId: versionId, legLimit: 8, keep: 5 };
    expect(() => chatRetrievalQuery({ ...ok, tenderVersionId: 'nope' })).toThrow();
    expect(() => chatRetrievalQuery({ ...ok, embedding: [1, 2] })).toThrow();
    expect(() => chatRetrievalQuery({ ...ok, legLimit: 0 })).toThrow();
    expect(() => chatRetrievalQuery({ ...ok, keep: 99 })).toThrow();
  });
});
