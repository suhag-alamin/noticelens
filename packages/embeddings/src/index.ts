export {
  EMBEDDING_BATCH_SIZE,
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL,
  EMBEDDING_REVISION,
  EmbeddingInputError,
  MAX_INPUT_CHARS,
  MAX_TEXTS_PER_CALL,
  createEmbedder,
  embedPassages,
  embedQuery,
  warmEmbeddings,
} from './embedder';
export type { Embedder, EmbedderOptions, FeatureExtractor } from './embedder';
export { cosineSimilarity } from './similarity';
