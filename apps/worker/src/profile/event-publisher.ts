import { type JobEventDto, workspaceEventsChannel } from '@noticelens/shared';
import type { Redis } from 'ioredis';
import type { EventPublisher } from './deps';

export class RedisEventPublisher implements EventPublisher {
  constructor(private readonly redis: Redis) {}

  async publish(event: JobEventDto): Promise<void> {
    await this.redis.publish(workspaceEventsChannel(event.workspaceId), JSON.stringify(event));
  }
}
