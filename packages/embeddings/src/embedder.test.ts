import { describe, expect, test, vi } from 'vitest';
import { EMBEDDING_DIMENSIONS, EmbeddingInputError, MAX_INPUT_CHARS, MAX_TEXTS_PER_CALL, createEmbedder } from './embedder';
import type { ExtractorOutput, FeatureExtractor } from './embedder';
import { cosineSimilarity } from './similarity';

const vector = (seed: number): number[] => Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => (i === seed % 384 ? 1 : 0));
const output = (rows: unknown): ExtractorOutput => ({ tolist: () => rows });

function recordingExtractor() {
  const calls: string[][] = [];
  const extractor: FeatureExtractor = async (texts, options) => {
    expect(options).toEqual({ pooling: 'mean', normalize: true });
    calls.push(texts);
    return output(texts.map((_, i) => vector(i)));
  };
  return { calls, extractor };
}

describe('createEmbedder', () => {
  test('prefixes passages and queries as e5 expects', async () => {
    const { calls, extractor } = recordingExtractor();
    const embedder = createEmbedder({ loader: async () => extractor });
    await embedder.embedPassages(['alpha']);
    await embedder.embedQuery('beta');
    expect(calls).toEqual([['passage: alpha'], ['query: beta']]);
  });

  test('splits work into batches of 32 and keeps order', async () => {
    const { calls, extractor } = recordingExtractor();
    const embedder = createEmbedder({ loader: async () => extractor });
    const texts = Array.from({ length: 70 }, (_, i) => `t${i}`);
    const vectors = await embedder.embedPassages(texts);
    expect(calls.map((batch) => batch.length)).toEqual([32, 32, 6]);
    expect(calls[2]?.[0]).toBe('passage: t64');
    expect(vectors).toHaveLength(70);
  });

  test('returns an empty array without loading the model for empty input', async () => {
    const loader = vi.fn();
    const embedder = createEmbedder({ loader });
    await expect(embedder.embedPassages([])).resolves.toEqual([]);
    expect(loader).not.toHaveBeenCalled();
  });

  test('loads the model once even for concurrent callers', async () => {
    const { extractor } = recordingExtractor();
    const loader = vi.fn().mockResolvedValue(extractor);
    const embedder = createEmbedder({ loader });
    await Promise.all([embedder.warm(), embedder.embedQuery('a'), embedder.embedPassages(['b'])]);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  test('retries loading after a failed load', async () => {
    const { extractor } = recordingExtractor();
    const loader = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(extractor);
    const embedder = createEmbedder({ loader });
    await expect(embedder.warm()).rejects.toThrow('offline');
    await expect(embedder.warm()).resolves.toBeUndefined();
  });

  test('rejects output with the wrong vector count or dimension', async () => {
    const wrongDims = createEmbedder({ loader: async () => async () => output([[1, 2, 3]]) });
    await expect(wrongDims.embedQuery('x')).rejects.toThrow('384 dimensions');
    const wrongCount = createEmbedder({ loader: async () => async () => output([vector(0)]) });
    await expect(wrongCount.embedPassages(['a', 'b'])).rejects.toThrow('2 vectors');
  });
});

describe('cosineSimilarity', () => {
  test('is 1 for identical and 0 for orthogonal vectors', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
  });

  test('is 0 when a vector has zero length', () => {
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
  });

  test('rejects mismatched lengths', () => {
    expect(() => cosineSimilarity([1], [1, 2])).toThrow('same length');
  });

  test('rejects an input above the per text cap without loading the model', async () => {
    const loader = vi.fn();
    const embedder = createEmbedder({ loader });
    await expect(embedder.embedPassages(['x'.repeat(MAX_INPUT_CHARS + 1)])).rejects.toBeInstanceOf(EmbeddingInputError);
    await expect(embedder.embedQuery('x'.repeat(MAX_INPUT_CHARS + 1))).rejects.toBeInstanceOf(EmbeddingInputError);
    expect(loader).not.toHaveBeenCalled();
  });

  test('rejects more texts than the per call cap', async () => {
    const embedder = createEmbedder({ loader: vi.fn() });
    const texts = Array.from({ length: MAX_TEXTS_PER_CALL + 1 }, () => 'a');
    await expect(embedder.embedPassages(texts)).rejects.toBeInstanceOf(EmbeddingInputError);
  });

  test('accepts an input exactly at the cap', async () => {
    const { extractor } = recordingExtractor();
    const embedder = createEmbedder({ loader: async () => extractor });
    await expect(embedder.embedPassages(['x'.repeat(MAX_INPUT_CHARS)])).resolves.toHaveLength(1);
  });
});
