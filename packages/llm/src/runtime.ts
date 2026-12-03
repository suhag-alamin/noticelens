import type { WorkerClient } from '@noticelens/db';
import { createPrismaCacheStore, createPrismaCallLog } from './adapters/prisma';
import type { PrismaCacheStore } from './adapters/prisma';
import type { ErrorReporter } from './call-log';
import { createFileCassetteStore } from './cassettes';
import type { LlmConfig } from './config';
import { createLlmGateway } from './gateway';
import type { LlmGateway, ProviderSlot } from './gateway';
import { createLiveProviders } from './live-providers';
import { createPromptRegistry } from './prompts/registry';
import { QuotaScheduler } from './quota';
import { createRedisQuotaStore } from './redis-quota';
import type { RedisEvalClient } from './redis-quota';

export interface LlmRuntimeDeps {
  config: LlmConfig;
  redis: RedisEvalClient;
  keyPrefix: string;
  workerClient: Pick<WorkerClient, 'db' | 'withWorkspace'>;
  actorId: string;
  report: ErrorReporter;
  providers?: readonly ProviderSlot[];
}

export interface LlmRuntime {
  gateway: LlmGateway;
  cache: PrismaCacheStore;
}

export function createLlmRuntime(deps: LlmRuntimeDeps): LlmRuntime {
  const { config } = deps;
  if (config.mode === 'fake' && !deps.providers) {
    throw new Error('LLM_MODE=fake needs injected providers');
  }
  const cache = createPrismaCacheStore(deps.workerClient, deps.actorId);
  const gateway = createLlmGateway({
    config,
    providers: deps.providers ?? createLiveProviders(config),
    cache,
    callLog: createPrismaCallLog(deps.workerClient, deps.actorId),
    quota: new QuotaScheduler(createRedisQuotaStore(deps.redis, deps.keyPrefix), {
      interactiveReserve: config.interactiveReserve,
      backgroundMaxWaitMs: config.backgroundMaxWaitMs,
      workspaceShare: config.workspaceShare,
      systemShare: config.systemShare,
      onStoreError: deps.report,
    }),
    prompts: createPromptRegistry(config.promptsDir),
    cassettes: createFileCassetteStore(config.cassetteDir),
    report: deps.report,
  });
  return { gateway, cache };
}
