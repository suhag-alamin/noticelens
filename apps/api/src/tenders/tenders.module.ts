import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { QUERY_EMBEDDER } from '../tokens';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { WorkspaceGuard } from '../workspaces/workspace.guard';
import { WorkspaceContextInterceptor } from '../workspaces/workspace-scope';
import { LazyQueryEmbedder } from './query-embedder';
import { TendersController } from './tenders.controller';
import { TendersService } from './tenders.service';

@Module({
  imports: [AuthModule],
  controllers: [TendersController],
  providers: [
    { provide: QUERY_EMBEDDER, useClass: LazyQueryEmbedder },
    TenantPrismaService,
    WorkspaceGuard,
    WorkspaceContextInterceptor,
    TendersService,
  ],
})
export class TendersModule {}
