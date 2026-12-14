import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { WorkspaceGuard } from '../workspaces/workspace.guard';
import { WorkspaceContextInterceptor } from '../workspaces/workspace-scope';
import { FilesController } from './files.controller';
import { FilesService } from './files.service';

@Module({
  imports: [AuthModule],
  controllers: [FilesController],
  providers: [TenantPrismaService, WorkspaceGuard, WorkspaceContextInterceptor, FilesService],
})
export class FilesModule {}
