import { tenderWaitersKey } from '@noticelens/shared';
import type { Redis } from 'ioredis';
import type { EventPublisher } from '../profile/deps';

export interface SummaryNotifier {
  summaryReady(tenderVersionId: string, tenderId: string): Promise<void>;
}

export class RedisSummaryNotifier implements SummaryNotifier {
  constructor(
    private readonly redis: Redis,
    private readonly prefix: string,
    private readonly events: EventPublisher,
  ) {}

  async summaryReady(tenderVersionId: string, tenderId: string): Promise<void> {
    const key = tenderWaitersKey(this.prefix, tenderVersionId);
    const [[, members]] = (await this.redis.multi().smembers(key).del(key).exec()) as [
      [Error | null, string[]],
      unknown,
    ];
    for (const workspaceId of members) {
      await this.events.publish({ type: 'tender', workspaceId, tenderId, kind: 'summary' });
    }
  }
}
