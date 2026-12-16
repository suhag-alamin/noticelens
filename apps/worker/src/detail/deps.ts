import type { WorkerClient } from '@noticelens/db';
import type { LlmRuntime } from '@noticelens/llm';
import type { Logger } from 'pino';
import type { EventPublisher } from '../profile/deps';

export interface DetailDeps {
  db: Pick<WorkerClient, 'db' | 'withWorkspace'>;
  llm: Pick<LlmRuntime, 'gateway'> | undefined;
  events: EventPublisher;
  logger: Pick<Logger, 'info' | 'warn'>;
}

export type DetailResult = 'done' | 'skipped';
