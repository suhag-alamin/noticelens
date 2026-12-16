import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { createWorkerClient, type WorkerClient } from '@noticelens/db';
import {
  CassetteMiss,
  LlmAborted,
  LlmDisabled,
  LlmUnavailable,
  ProviderError,
  QuotaDeferred,
  QuotaExhausted,
  QuotaImpossible,
  buildLlmConfig,
  createLlmRuntime,
  type LlmRuntime,
  type StreamRequest,
  type StreamResult,
} from '@noticelens/llm';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import { ApiError } from '../errors/api-error';
import { ENV, LOGGER, REDIS } from '../tokens';

const LLM_ACTOR_ID = 'system:llm';

export interface ChatLlm {
  stream(request: StreamRequest): Promise<StreamResult>;
}

const UNAVAILABLE_MESSAGE = 'The assistant is unavailable right now. Try again in a moment.';

export function toChatError(error: unknown): unknown {
  if (error instanceof ApiError || error instanceof LlmAborted) return error;
  if (
    error instanceof LlmUnavailable ||
    error instanceof LlmDisabled ||
    error instanceof QuotaExhausted ||
    error instanceof QuotaImpossible ||
    error instanceof QuotaDeferred ||
    error instanceof CassetteMiss ||
    error instanceof ProviderError
  ) {
    return new ApiError('LLM_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  }
  return error;
}

@Injectable()
export class RuntimeChatLlm implements ChatLlm, OnApplicationShutdown {
  private runtime: LlmRuntime | null = null;
  private workerClient: WorkerClient | null = null;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  async stream(request: StreamRequest): Promise<StreamResult> {
    return this.build().gateway.stream(request);
  }

  private build(): LlmRuntime {
    if (this.runtime) return this.runtime;
    const workerUrl = this.env.DATABASE_URL_WORKER;
    const config = buildLlmConfig(this.env);
    if (!config || !workerUrl) throw new ApiError('LLM_UNAVAILABLE', UNAVAILABLE_MESSAGE);
    this.workerClient = createWorkerClient(workerUrl);
    this.runtime = createLlmRuntime({
      config,
      redis: this.redis,
      keyPrefix: this.env.QUEUE_PREFIX,
      workerClient: this.workerClient,
      actorId: LLM_ACTOR_ID,
      report: (message, err) => this.logger.warn({ err }, message),
    });
    return this.runtime;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.workerClient?.close();
  }
}
