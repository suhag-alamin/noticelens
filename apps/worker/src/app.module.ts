import { type DynamicModule, Module, type Provider } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import type { Logger } from 'pino';
import { ConfigModule } from './config/config.module';
import type { Env } from './config/env';
import { JobRuntime } from './jobs/job-runtime';
import { SampleJobHandler } from './jobs/sample.handler';
import { WorkerHost } from './jobs/worker-host';
import { LoggerModule } from './logger/logger.module';
import { MetricsModule } from './metrics/metrics.module';
import { QueueModule } from './queue/queue.module';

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
        ...(env.ENABLE_SAMPLE_JOB ? [SampleJobHandler] : []),
        ...extraHandlers,
      ],
      exports: [WorkerHost, JobRuntime],
    };
  }
}
