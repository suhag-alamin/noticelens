import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminAuditController } from './admin-audit.controller';
import { AuditQueryService } from './audit-query.service';
import { InviteAcceptService } from './invite-accept.service';
import { InvitesController } from './invites.controller';
import { InvitesService } from './invites.service';
import { MembersService } from './members.service';
import { SeatPolicy } from './seat-policy';
import { TenantPrismaService } from './tenant-prisma.service';
import { WorkspaceGuard } from './workspace.guard';
import { WorkspaceContextInterceptor } from './workspace-scope';
import { WorkspacesController } from './workspaces.controller';
import { WorkspacesService } from './workspaces.service';

@Module({
  imports: [AuthModule],
  controllers: [WorkspacesController, InvitesController, AdminAuditController],
  providers: [
    TenantPrismaService,
    WorkspacesService,
    MembersService,
    InvitesService,
    InviteAcceptService,
    AuditQueryService,
    SeatPolicy,
    WorkspaceGuard,
    WorkspaceContextInterceptor,
  ],
})
export class WorkspacesModule {}
