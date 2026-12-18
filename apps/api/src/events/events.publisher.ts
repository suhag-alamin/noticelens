import { Inject, Injectable } from '@nestjs/common';
import { type WorkspaceEventDto, workspaceEventsChannel } from '@noticelens/shared';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import { LOGGER, REDIS } from '../tokens';

@Injectable()
export class EventsPublisher {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  async publish(events: readonly WorkspaceEventDto[]): Promise<void> {
    for (const event of events) {
      try {
        await this.redis.publish(workspaceEventsChannel(event.workspaceId), JSON.stringify(event));
      } catch (err) {
        this.logger.warn({ err, type: event.type }, 'workspace event publish failed');
      }
    }
  }
}
