import { EMBEDDING_DIMENSIONS as DB_DIMENSIONS } from '@noticelens/db';
import { beforeAll, describe, expect, test } from 'vitest';
import { EMBEDDING_DIMENSIONS, createEmbedder } from '../src/embedder';
import { cosineSimilarity } from '../src/similarity';

describe('multilingual-e5-small embeddings', () => {
  const embedder = createEmbedder(process.env['HF_CACHE_DIR'] ? { cacheDir: process.env['HF_CACHE_DIR'] } : {});

  beforeAll(async () => {
    await embedder.warm();
  }, 600_000);

  test('matches the database vector column width', () => {
    expect(EMBEDDING_DIMENSIONS).toBe(DB_DIMENSIONS);
  });

  test('returns unit length vectors of 384 dimensions', async () => {
    const [vector] = await embedder.embedPassages(['Supply of road maintenance equipment']);
    expect(vector).toHaveLength(384);
    const norm = Math.sqrt((vector ?? []).reduce((sum, x) => sum + x * x, 0));
    expect(norm).toBeCloseTo(1, 3);
  });

  test('places paraphrases in different languages closer than unrelated text', async () => {
    const [english, german, french, unrelated] = await embedder.embedPassages([
      'Construction of a new bridge over the river including road works',
      'Bau einer neuen Brücke über den Fluss einschließlich Straßenbauarbeiten',
      "Construction d'un nouveau pont sur la rivière, y compris des travaux routiers",
      'Catering services for a primary school canteen with vegetarian menus',
    ]);
    const sameMeaning = [cosineSimilarity(english ?? [], german ?? []), cosineSimilarity(english ?? [], french ?? [])];
    const differentMeaning = cosineSimilarity(english ?? [], unrelated ?? []);
    for (const score of sameMeaning) {
      expect(score).toBeGreaterThan(differentMeaning);
    }
  });

  test('ranks the matching passage first for a query', async () => {
    const passages = await embedder.embedPassages([
      'Software development services for a municipal tax portal',
      'Winter road salt delivery for regional highways',
    ]);
    const query = await embedder.embedQuery('IT services for a city tax website');
    const scores = passages.map((passage) => cosineSimilarity(query, passage));
    expect(scores[0]).toBeGreaterThan(scores[1] ?? 0);
  });
});
