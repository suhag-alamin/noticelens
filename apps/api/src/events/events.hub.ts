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
  private readonly pending = new Map<string, Promise<void>>();

  constructor(
    @Inject(ENV) env: Env,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    this.subscriber = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
    this.subscriber.on('error', (err) => logger.warn({ err }, 'events redis error'));
    this.subscriber.on('message', (channel: string, payload: string) => {
      for (const listener of this.listeners.get(channel) ?? []) listener(payload);
    });
  }

  async subscribe(workspaceId: string, listener: Listener): Promise<() => Promise<void>> {
    const channel = workspaceEventsChannel(workspaceId);
    let set = this.listeners.get(channel);
    if (!set) {
      set = new Set();
      this.listeners.set(channel, set);
      const pending = this.subscriber.subscribe(channel).then(() => undefined);
      this.pending.set(channel, pending);
      try {
        await pending;
      } catch (err) {
        this.listeners.delete(channel);
        throw err;
      } finally {
        this.pending.delete(channel);
      }
    } else {
      await this.pending.get(channel);
    }
    set.add(listener);
    return async () => {
      const current = this.listeners.get(channel);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.listeners.delete(channel);
        await this.subscriber.unsubscribe(channel).catch((err: unknown) => {
          this.logger.warn({ err }, 'events redis unsubscribe failed');
        });
      }
    };
  }

  async onApplicationShutdown(): Promise<void> {
    this.subscriber.disconnect();
  }
}
