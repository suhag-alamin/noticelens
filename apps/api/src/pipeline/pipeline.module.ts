import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { EventsModule } from '../events/events.module';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { WorkspaceGuard } from '../workspaces/workspace.guard';
import { WorkspaceContextInterceptor } from '../workspaces/workspace-scope';
import { ActivityService } from './activity.service';
import { PipelineController } from './pipeline.controller';
import { PipelineService } from './pipeline.service';

@Module({
  imports: [AuthModule, BillingModule, EventsModule],
  controllers: [PipelineController],
  providers: [
    TenantPrismaService,
    WorkspaceGuard,
    WorkspaceContextInterceptor,
    PipelineService,
    ActivityService,
  ],
})
export class PipelineModule {}
