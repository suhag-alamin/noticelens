import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { workspaceEventsChannel } from '@noticelens/shared';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import { ENV, LOGGER } from '../tokens';

type Listener = (payload: string) => void;

@Injectable()
export class EventsHub implements OnApplicationShutdown {
  private readonly subscriber: Redis;
  private readonly listeners = new Map<string, Set<Listener>>();

  constructor(
    @Inject(ENV) env: Env,
    @Inject(LOGGER) logger: Logger,
  ) {
    this.subscriber = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
    this.subscriber.on('error', (err) => logger.warn({ err }, 'events redis error'));
    this.subscriber.on('message', (channel: string, payload: string) => {
      for (const listener of this.listeners.get(channel) ?? []) listener(payload);
    });
  }

  async subscribe(workspaceId: string, listener: Listener): Promise<() => Promise<void>> {
    const channel = workspaceEventsChannel(workspaceId);
    const existing = this.listeners.get(channel);
    if (existing) {
      existing.add(listener);
    } else {
      this.listeners.set(channel, new Set([listener]));
      await this.subscriber.subscribe(channel);
    }
    return async () => {
      const set = this.listeners.get(channel);
      if (!set) return;
      set.delete(listener);
      if (set.size === 0) {
        this.listeners.delete(channel);
        await this.subscriber.unsubscribe(channel);
      }
    };
  }

  async onApplicationShutdown(): Promise<void> {
    this.subscriber.disconnect();
  }
}
