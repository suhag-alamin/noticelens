import { Body, Controller, Get, Inject, Param, Post, Res } from '@nestjs/common';
import {
  CHAT_HEARTBEAT_MS,
  chatRequestSchema,
  type ChatRequest,
  type ChatThreadDto,
} from '@noticelens/shared';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import type { Logger } from 'pino';
import { LOGGER } from '../tokens';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Roles } from '../workspaces/roles';
import { WorkspaceScope } from '../workspaces/workspace-scope';
import { ChatService } from './chat.service';
import { SSE_HEARTBEAT, formatSseEvent } from './sse';

const idPipe = new ZodValidationPipe(z.uuid());

@Controller()
export class ChatController {
  constructor(
    @Inject(ChatService) private readonly chat: ChatService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  @Post('w/:workspaceId/tenders/:tenderId/chat')
  @WorkspaceScope()
  @Roles('member')
  async ask(
    @Param('tenderId', idPipe) tenderId: string,
    @Body(new ZodValidationPipe(chatRequestSchema)) body: ChatRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const controller = new AbortController();
    const raw = reply.raw;
    const onClose = (): void => {
      if (!raw.writableEnded) controller.abort();
    };
    raw.on('close', onClose);
    try {
      const run = await this.chat.begin(tenderId, body, controller.signal);
      if (controller.signal.aborted) {
        await run.cancel();
        return;
      }
      reply.hijack();
      raw.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
      raw.write(': connected\n\n');
      const heartbeat = setInterval(() => {
        if (!raw.destroyed && !raw.writableEnded) raw.write(SSE_HEARTBEAT);
      }, CHAT_HEARTBEAT_MS);
      try {
        for await (const event of run.events()) {
          if (controller.signal.aborted) break;
          raw.write(formatSseEvent(event));
        }
      } catch (error) {
        this.logger.error({ err: error }, 'chat stream failed');
        if (!raw.destroyed && !raw.writableEnded) {
          raw.write(
            formatSseEvent({
              event: 'error',
              data: { code: 'INTERNAL', message: 'Something went wrong. Try again.' },
            }),
          );
        }
      } finally {
        clearInterval(heartbeat);
        if (!raw.writableEnded) raw.end();
      }
    } catch (error) {
      if (!reply.sent && !raw.headersSent) throw error;
      if (!raw.writableEnded) raw.end();
    } finally {
      raw.off('close', onClose);
    }
  }

  @Get('w/:workspaceId/chat/threads/:threadId')
  @WorkspaceScope()
  thread(@Param('threadId', idPipe) threadId: string): Promise<ChatThreadDto> {
    return this.chat.thread(threadId);
  }
}
