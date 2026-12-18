import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { WorkspaceGuard } from '../workspaces/workspace.guard';
import { WorkspaceContextInterceptor } from '../workspaces/workspace-scope';
import { EventsController } from './events.controller';
import { EventsHub } from './events.hub';
import { EventsPublisher } from './events.publisher';

@Module({
  imports: [AuthModule],
  controllers: [EventsController],
  providers: [TenantPrismaService, WorkspaceGuard, WorkspaceContextInterceptor, EventsHub, EventsPublisher],
  exports: [EventsPublisher],
})
export class EventsModule {}
