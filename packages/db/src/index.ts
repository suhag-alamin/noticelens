export { Prisma } from './generated/client';
export { createGlobalReadClient, createWorkerClient } from './global';
export type { GlobalReadClient, TransactionOptions, WorkerClient } from './global';
export { createTenantClient } from './tenant';
export type { TenantClient, TenantContext, TenantTx } from './tenant';
export {
  EMBEDDING_DIMENSIONS,
  searchChunksByEmbedding,
  searchProfileVersionsByEmbedding,
  setChunkEmbedding,
  setProfileVersionEmbedding,
  toVectorLiteral,
} from './vector';
export type { ChunkHit, ProfileVersionHit } from './vector';
export { createAuthClient } from './auth';
export type { AuthClient } from './auth';
