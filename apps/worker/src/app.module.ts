import { type DynamicModule, Module, type Provider } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { createEmailTransport } from '@tenderlens/email';
import type { Logger } from 'pino';
import { ConfigModule } from './config/config.module';
import type { Env } from './config/env';
import { EmailSendHandler } from './jobs/email.handler';
import { JobRuntime } from './jobs/job-runtime';
import { SampleJobHandler } from './jobs/sample.handler';
import { WorkerHost } from './jobs/worker-host';
import { LoggerModule } from './logger/logger.module';
import { MetricsModule } from './metrics/metrics.module';
import { QueueModule } from './queue/queue.module';
import { EMAIL_TRANSPORT } from './tokens';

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
        ...extraHandlers,
      ],
      exports: [WorkerHost, JobRuntime],
    };
  }
}
