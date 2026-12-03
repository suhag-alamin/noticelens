export const EMBEDDING_MODEL = 'Xenova/multilingual-e5-small';
export const EMBEDDING_DIMENSIONS = 384;
export const EMBEDDING_BATCH_SIZE = 32;
export const EMBEDDING_REVISION = '761b726dd34fb83930e26aab4e9ac3899aa1fa78';
export const MAX_INPUT_CHARS = 8_000;
export const MAX_TEXTS_PER_CALL = 2_000;

export class EmbeddingInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmbeddingInputError';
  }
}

const PASSAGE_PREFIX = 'passage: ';
const QUERY_PREFIX = 'query: ';

export interface ExtractorOptions {
  pooling: 'mean';
  normalize: true;
}

export interface ExtractorOutput {
  tolist(): unknown;
}

export type FeatureExtractor = (texts: string[], options: ExtractorOptions) => Promise<ExtractorOutput>;

export interface EmbedderOptions {
  model?: string;
  revision?: string;
  localOnly?: boolean;
  cacheDir?: string;
  batchSize?: number;
  loader?: () => Promise<FeatureExtractor>;
}

export interface Embedder {
  embedPassages(texts: readonly string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
  warm(): Promise<void>;
}

interface LoadOptions {
  model: string;
  revision: string;
  localOnly: boolean;
  cacheDir: string | undefined;
}

async function loadTransformersExtractor({ model, revision, localOnly, cacheDir }: LoadOptions): Promise<FeatureExtractor> {
  const { env, pipeline } = await import('@huggingface/transformers');
  if (cacheDir) {
    env.cacheDir = cacheDir;
  }
  env.allowRemoteModels = !localOnly;
  const extractor = await pipeline('feature-extraction', model, { dtype: 'q8', revision });
  return (texts, options) => extractor(texts, options);
}

function assertInputs(texts: readonly string[]): void {
  if (texts.length > MAX_TEXTS_PER_CALL) {
    throw new EmbeddingInputError(`At most ${MAX_TEXTS_PER_CALL} texts can be embedded per call`);
  }
  if (texts.some((text) => text.length > MAX_INPUT_CHARS)) {
    throw new EmbeddingInputError(`A text exceeds ${MAX_INPUT_CHARS} characters, split it into chunks first`);
  }
}

function toVectors(output: ExtractorOutput, expected: number): number[][] {
  const rows = output.tolist();
  const isMatrix =
    Array.isArray(rows) &&
    rows.length === expected &&
    rows.every((row) => Array.isArray(row) && row.length === EMBEDDING_DIMENSIONS);
  if (!isMatrix) {
    throw new Error(`Embedding output must be ${expected} vectors of ${EMBEDDING_DIMENSIONS} dimensions`);
  }
  return rows as number[][];
}

export function createEmbedder(options: EmbedderOptions = {}): Embedder {
  const model = options.model ?? EMBEDDING_MODEL;
  const batchSize = options.batchSize ?? EMBEDDING_BATCH_SIZE;
  const load =
    options.loader ??
    (() =>
      loadTransformersExtractor({
        model,
        revision: options.revision ?? EMBEDDING_REVISION,
        localOnly: options.localOnly ?? false,
        cacheDir: options.cacheDir,
      }));
  let extractor: Promise<FeatureExtractor> | null = null;

  const getExtractor = (): Promise<FeatureExtractor> => {
    extractor ??= load().catch((error: unknown) => {
      extractor = null;
      throw error;
    });
    return extractor;
  };

  async function embed(texts: readonly string[], prefix: string): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }
    assertInputs(texts);
    const run = await getExtractor();
    const vectors: number[][] = [];
    for (let start = 0; start < texts.length; start += batchSize) {
      const batch = texts.slice(start, start + batchSize).map((text) => `${prefix}${text}`);
      const output = await run(batch, { pooling: 'mean', normalize: true });
      vectors.push(...toVectors(output, batch.length));
    }
    return vectors;
  }

  return {
    embedPassages: (texts) => embed(texts, PASSAGE_PREFIX),
    async embedQuery(text) {
      const [vector] = await embed([text], QUERY_PREFIX);
      if (!vector) {
        throw new Error('Embedding output was empty');
      }
      return vector;
    },
    async warm() {
      await embed(['warm up'], PASSAGE_PREFIX);
    },
  };
}

let defaultEmbedder: Embedder | null = null;

function shared(): Embedder {
  defaultEmbedder ??= createEmbedder({
    ...(process.env['HF_CACHE_DIR'] ? { cacheDir: process.env['HF_CACHE_DIR'] } : {}),
    ...(process.env['EMBEDDING_REVISION'] ? { revision: process.env['EMBEDDING_REVISION'] } : {}),
    localOnly: process.env['HF_LOCAL_ONLY'] === 'true',
  });
  return defaultEmbedder;
}

export const embedPassages = (texts: readonly string[]): Promise<number[][]> => shared().embedPassages(texts);
export const embedQuery = (text: string): Promise<number[]> => shared().embedQuery(text);
export const warmEmbeddings = (): Promise<void> => shared().warm();
