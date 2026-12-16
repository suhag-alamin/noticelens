import { type DynamicModule, Module, type Provider } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { createWorkerClient, type WorkerClient } from '@noticelens/db';
import { buildLlmConfig, createLlmRuntime } from '@noticelens/llm';
import type { Redis } from 'ioredis';
import { createEmailTransport } from '@noticelens/email';
import type { Logger } from 'pino';
import { ConfigModule } from './config/config.module';
import { detailProviders } from './detail/detail.providers';
import { enrichProviders } from './enrich/enrich.providers.js';
import { matchProviders } from './match/match.providers';
import { profileProviders } from './profile/profile.providers';
import { ingestProviders } from './ingest/ingest.providers.js';
import { OutboxRelayService } from './ingest/outbox-relay.service.js';
import type { Env } from './config/env';
import { BillingProcessEventHandler } from './jobs/billing.handler';
import { EmailSendHandler } from './jobs/email.handler';
import { EmbeddingsWarmup } from './jobs/embeddings-warmup';
import { JobRuntime } from './jobs/job-runtime';
import { SampleJobHandler } from './jobs/sample.handler';
import { StripeSubscriptionSource } from './jobs/stripe-subscription-source';
import { WorkerHost } from './jobs/worker-host';
import { LoggerModule } from './logger/logger.module';
import { MetricsModule } from './metrics/metrics.module';
import { QueueModule } from './queue/queue.module';
import {
  EMAIL_TRANSPORT,
  LLM_RUNTIME,
  LOGGER,
  REDIS,
  SUBSCRIPTION_SOURCE,
  WORKER_DB,
} from './tokens';
import { WorkerDbShutdown } from './jobs/worker-db-shutdown';

function buildTransport(env: Env): ReturnType<typeof createEmailTransport> {
  if (env.MAIL_TRANSPORT === 'resend') {
    return createEmailTransport({
      kind: 'resend',
      from: env.EMAIL_FROM,
      apiKey: env.RESEND_API_KEY ?? '',
    });
  }
  return createEmailTransport({
    kind: 'smtp',
    from: env.EMAIL_FROM,
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
  });
}

const LLM_ACTOR_ID = 'system:llm';

function dbProviders(env: Env): Provider[] {
  const databaseUrl = env.DATABASE_URL_WORKER;
  if (
    !databaseUrl ||
    !(
      env.STRIPE_SECRET_KEY ||
      env.LLM_MODE ||
      env.INGEST_ENABLED ||
      env.ENRICH_ENABLED ||
      env.PROFILES_ENABLED ||
      env.MATCH_ENABLED
    )
  )
    return [];
  return [
    { provide: WORKER_DB, useFactory: (): WorkerClient => createWorkerClient(databaseUrl) },
    WorkerDbShutdown,
  ];
}

function billingProviders(env: Env): Provider[] {
  const stripeKey = env.STRIPE_SECRET_KEY;
  if (!env.DATABASE_URL_WORKER || !stripeKey) return [];
  return [
    { provide: SUBSCRIPTION_SOURCE, useFactory: () => new StripeSubscriptionSource(stripeKey) },
    BillingProcessEventHandler,
  ];
}

function llmProviders(env: Env): Provider[] {
  if (!env.DATABASE_URL_WORKER) return [];
  const config = buildLlmConfig(env);
  if (!config) return [];
  return [
    {
      provide: LLM_RUNTIME,
      inject: [REDIS, WORKER_DB, LOGGER],
      useFactory: (redis: Redis, workerClient: WorkerClient, logger: Logger) =>
        createLlmRuntime({
          config,
          redis,
          keyPrefix: env.QUEUE_PREFIX,
          workerClient,
          actorId: LLM_ACTOR_ID,
          report: (message, err) => logger.warn({ err }, message),
        }),
    },
  ];
}

function embeddingProviders(env: Env): Provider[] {
  return env.EMBEDDINGS_WARM ? [EmbeddingsWarmup] : [];
}

function relayProviders(env: Env): Provider[] {
  if (!env.DATABASE_URL_WORKER || !(env.INGEST_ENABLED || env.ENRICH_ENABLED || env.MATCH_ENABLED || env.PROFILES_ENABLED)) return [];
  return [OutboxRelayService];
}

@Module({})
export class WorkerModule {
  static register(env: Env, logger: Logger, extraHandlers: Provider[] = []): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        ConfigModule.forRoot(env),
        LoggerModule.forRoot(logger),
        MetricsModule,
        QueueModule,
        DiscoveryModule,
      ],
      providers: [
        JobRuntime,
        WorkerHost,
        { provide: EMAIL_TRANSPORT, useFactory: () => buildTransport(env) },
        EmailSendHandler,
        ...(env.ENABLE_SAMPLE_JOB ? [SampleJobHandler] : []),
        ...dbProviders(env),
        ...billingProviders(env),
        ...llmProviders(env),
        ...embeddingProviders(env),
        ...ingestProviders(env),
        ...enrichProviders(env),
        ...profileProviders(env),
        ...matchProviders(env),
        ...detailProviders(env),
        ...relayProviders(env),
        ...extraHandlers,
      ],
      exports: [WorkerHost, JobRuntime],
    };
  }
}
