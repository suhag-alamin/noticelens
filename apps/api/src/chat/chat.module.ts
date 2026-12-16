import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { CHAT_LLM, QUERY_EMBEDDER } from '../tokens';
import { LazyQueryEmbedder } from '../tenders/query-embedder';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { WorkspaceGuard } from '../workspaces/workspace.guard';
import { WorkspaceContextInterceptor } from '../workspaces/workspace-scope';
import { RuntimeChatLlm } from './chat-llm';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';

@Module({
  imports: [AuthModule, BillingModule],
  controllers: [ChatController],
  providers: [
    { provide: QUERY_EMBEDDER, useClass: LazyQueryEmbedder },
    { provide: CHAT_LLM, useClass: RuntimeChatLlm },
    TenantPrismaService,
    WorkspaceGuard,
    WorkspaceContextInterceptor,
    ChatService,
  ],
})
export class ChatModule {}
