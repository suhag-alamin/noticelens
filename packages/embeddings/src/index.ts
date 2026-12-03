export {
  EMBEDDING_BATCH_SIZE,
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL,
  createEmbedder,
  embedPassages,
  embedQuery,
  warmEmbeddings,
} from './embedder';
export type { Embedder, EmbedderOptions, FeatureExtractor } from './embedder';
export { cosineSimilarity } from './similarity';
