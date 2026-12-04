import { createPrismaClient } from './client';
import { runInWorkspace } from './tenant';
import type { PrismaClient } from './generated/client';
import type { TenantClient, TenantTx } from './tenant';
import { searchChunksByEmbedding } from './vector';
import type { ChunkHit, ChunkSearchInput } from './vector';

type GlobalDelegates = Pick<PrismaClient, 'buyer' | 'tender' | 'tenderVersion' | 'tenderChunk' | 'plan'>;

type WorkerDelegates = GlobalDelegates &
  Pick<
    PrismaClient,
    | 'ingestSource'
    | 'ingestRun'
    | 'ingestFailure'
    | 'evalLabel'
    | 'evalRun'
    | 'evalResult'
    | 'llmCache'
    | 'llmCall'
    | 'outbox'
    | 'stripeEvent'
    | 'user'
    | 'workspace'
    | 'membership'
    | 'subscription'
    | 'companyProfile'
    | 'profileVersion'
    | 'alert'
    | '$queryRaw'
    | '$executeRaw'
  >;

export interface GlobalReadClient {
  db: GlobalDelegates;
  searchChunks(input: ChunkSearchInput): Promise<ChunkHit[]>;
  close(): Promise<void>;
}

export interface TransactionOptions {
  timeoutMs?: number;
}

export interface WorkerClient extends TenantClient {
  db: WorkerDelegates;
  transaction<T>(fn: (tx: TenantTx) => Promise<T>, options?: TransactionOptions): Promise<T>;
}

export function createGlobalReadClient(connectionString: string): GlobalReadClient {
  const prisma = createPrismaClient(connectionString);
  return {
    db: {
      buyer: prisma.buyer,
      tender: prisma.tender,
      tenderVersion: prisma.tenderVersion,
      tenderChunk: prisma.tenderChunk,
      plan: prisma.plan,
    },
    searchChunks: (input) => searchChunksByEmbedding(prisma, input),
    close: () => prisma.$disconnect(),
  };
}

export function createWorkerClient(connectionString: string): WorkerClient {
  const prisma = createPrismaClient(connectionString);
  return {
    db: {
      buyer: prisma.buyer,
      tender: prisma.tender,
      tenderVersion: prisma.tenderVersion,
      tenderChunk: prisma.tenderChunk,
      plan: prisma.plan,
      ingestSource: prisma.ingestSource,
      ingestRun: prisma.ingestRun,
      ingestFailure: prisma.ingestFailure,
      evalLabel: prisma.evalLabel,
      evalRun: prisma.evalRun,
      evalResult: prisma.evalResult,
      llmCache: prisma.llmCache,
      llmCall: prisma.llmCall,
      outbox: prisma.outbox,
      stripeEvent: prisma.stripeEvent,
      user: prisma.user,
      workspace: prisma.workspace,
      membership: prisma.membership,
      subscription: prisma.subscription,
      companyProfile: prisma.companyProfile,
      profileVersion: prisma.profileVersion,
      alert: prisma.alert,
      $queryRaw: prisma.$queryRaw.bind(prisma),
      $executeRaw: prisma.$executeRaw.bind(prisma),
    },
    withWorkspace: (ctx, fn) => runInWorkspace(prisma, ctx, fn),
    transaction: (fn, options) =>
      prisma.$transaction(fn, options?.timeoutMs ? { timeout: options.timeoutMs } : undefined),
    close: () => prisma.$disconnect(),
  };
}
