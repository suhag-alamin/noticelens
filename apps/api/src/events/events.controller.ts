import { Controller, Get, Inject, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { requireWorkspaceContext } from '../common/workspace-context';
import { Roles } from '../workspaces/roles';
import { WorkspaceScope } from '../workspaces/workspace-scope';
import { routeEvent } from './event-routing';
import { EventsHub } from './events.hub';

export const HEARTBEAT_INTERVAL_MS = 15_000;

@Controller()
export class EventsController {
  constructor(@Inject(EventsHub) private readonly hub: EventsHub) {}

  @Get('w/:workspaceId/events')
  @WorkspaceScope()
  @Roles('viewer')
  async stream(@Req() request: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    const { workspaceId, userId } = requireWorkspaceContext();
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    raw.write(': connected\n\n');

    let isClosed = false;
    let unsubscribe: (() => Promise<void>) | null = null;
    const heartbeat = setInterval(() => raw.write(': ping\n\n'), HEARTBEAT_INTERVAL_MS);
    request.raw.on('close', () => {
      isClosed = true;
      clearInterval(heartbeat);
      if (unsubscribe) void unsubscribe();
    });

    const release = await this.hub.subscribe(workspaceId, (payload) => {
      const name = routeEvent(payload, userId);
      if (name) raw.write(`event: ${name}\ndata: ${payload}\n\n`);
    });
    if (isClosed) {
      void release();
      return;
    }
    unsubscribe = release;
  }
}
