import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { Logger } from 'pino';
import { ConfigModule } from './config/config.module';
import type { Env } from './config/env';
import { AuthModule } from './auth/auth.module';
import { BillingModule } from './billing/billing.module';
import { ChatModule } from './chat/chat.module';
import { AllExceptionsFilter } from './errors/all-exceptions.filter';
import { EventsModule } from './events/events.module';
import { FilesModule } from './files/files.module';
import { HealthModule } from './health/health.module';
import { InfraModule } from './infra/infra.module';
import { IngestAdminModule } from './ingest-admin/ingest-admin.module';
import { LoggerModule } from './logger/logger.module';
import { MetricsModule } from './metrics/metrics.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PipelineModule } from './pipeline/pipeline.module';
import { ProfilesModule } from './profiles/profiles.module';
import { TendersModule } from './tenders/tenders.module';
import { StorageModule } from './storage/storage.module';
import { WorkspacesModule } from './workspaces/workspaces.module';

@Module({})
export class AppModule {
  static register(env: Env, logger: Logger): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(env),
        LoggerModule.forRoot(logger),
        InfraModule,
        StorageModule,
        MetricsModule,
        HealthModule,
        AuthModule,
        WorkspacesModule,
        BillingModule,
        IngestAdminModule,
        FilesModule,
        ProfilesModule,
        TendersModule,
        ChatModule,
        PipelineModule,
        NotificationsModule,
        EventsModule,
      ],
      providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
