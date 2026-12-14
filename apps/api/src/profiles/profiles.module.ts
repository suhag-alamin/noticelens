import { Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { Logger } from 'pino';
import { AuthModule } from '../auth/auth.module';
import type { Env } from '../config/env';
import { ENV, LOGGER, PROFILE_QUEUE } from '../tokens';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { WorkspaceGuard } from '../workspaces/workspace.guard';
import { WorkspaceContextInterceptor } from '../workspaces/workspace-scope';
import { ProfileLimitPolicy } from './profile-limit.policy';
import { ProfileQueueProducer } from './profile-queue.producer';
import { ProfilesController } from './profiles.controller';
import { ProfilesService } from './profiles.service';

@Module({
  imports: [AuthModule],
  controllers: [ProfilesController],
  providers: [
    {
      provide: PROFILE_QUEUE,
      inject: [ENV, LOGGER],
      useFactory: (env: Env, logger: Logger) =>
        new ProfileQueueProducer(env.REDIS_URL, env.QUEUE_PREFIX, logger),
    },
    TenantPrismaService,
    WorkspaceGuard,
    WorkspaceContextInterceptor,
    ProfileLimitPolicy,
    ProfilesService,
  ],
})
export class ProfilesModule implements OnApplicationShutdown {
  constructor(@Inject(PROFILE_QUEUE) private readonly queue: ProfileQueueProducer) {}

  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}
