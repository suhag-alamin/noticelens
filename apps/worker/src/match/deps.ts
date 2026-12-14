import type { WorkerClient } from '@noticelens/db';
import type { LlmRuntime } from '@noticelens/llm';
import type { Logger } from 'pino';

export interface JudgeBudget {
  used(profileId: string, day: string): Promise<number>;
  claim(profileId: string, day: string, limit: number): Promise<boolean>;
  release(profileId: string, day: string): Promise<void>;
}

export interface MatchDeps {
  db: Pick<WorkerClient, 'db' | 'withWorkspace' | 'transaction'>;
  llm: Pick<LlmRuntime, 'gateway'> | undefined;
  budget: JudgeBudget;
  logger: Pick<Logger, 'info' | 'warn'>;
  now: () => Date;
}

export const MATCH_ACTOR = 'system:match';
