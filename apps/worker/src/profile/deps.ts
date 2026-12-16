import type { WorkerClient } from '@noticelens/db';
import type { Embedder } from '@noticelens/embeddings';
import type { LlmRuntime } from '@noticelens/llm';
import type { WorkspaceEventDto } from '@noticelens/shared';
import type { Logger } from 'pino';

export interface ObjectReader {
  get(key: string): Promise<Buffer>;
}

export interface EventPublisher {
  publish(event: WorkspaceEventDto): Promise<void>;
}

export interface ProfileDeps {
  db: Pick<WorkerClient, 'db' | 'withWorkspace'>;
  llm: Pick<LlmRuntime, 'gateway'>;
  embedder: Pick<Embedder, 'embedQuery'>;
  storage: ObjectReader;
  events: EventPublisher;
  logger: Pick<Logger, 'info' | 'warn'>;
}
