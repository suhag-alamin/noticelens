import type { WorkerClient } from '@noticelens/db';
import type { Embedder } from '@noticelens/embeddings';
import type { LlmRuntime } from '@noticelens/llm';
import type { Logger } from 'pino';
import type { SummaryNotifier } from './summary-notifier';

export interface EnrichDeps {
  db: Pick<WorkerClient, 'db' | 'transaction'>;
  llm: Pick<LlmRuntime, 'gateway'>;
  embedder: Pick<Embedder, 'embedPassages'>;
  logger: Pick<Logger, 'info' | 'warn'>;
  notifier?: SummaryNotifier;
}

export type StageResult = 'done' | 'skipped';
