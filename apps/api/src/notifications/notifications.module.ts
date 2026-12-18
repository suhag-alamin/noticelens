import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { WorkspaceGuard } from '../workspaces/workspace.guard';
import { WorkspaceContextInterceptor } from '../workspaces/workspace-scope';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [AuthModule],
  controllers: [NotificationsController],
  providers: [TenantPrismaService, WorkspaceGuard, WorkspaceContextInterceptor, NotificationsService],
})
export class NotificationsModule {}
