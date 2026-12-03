import { initialBucket, takeFromBucket } from './bucket';
import type { BucketParams, BucketState } from './bucket';
import { abortableSleep, throwIfAborted } from './abort';
import { QuotaExhausted, QuotaImpossible } from './errors';
import type { QuotaLimits } from './config';
import type { Priority } from './types';

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

export const SYSTEM_SUBJECT = 'system';
const SUBJECT_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export interface TakeRequest {
  provider: string;
  limits: QuotaLimits;
  tokens: number;
  reserveFraction: number;
  subject: string;
  subjectShare: number;
  now: number;
}

export interface TakeOutcome {
  granted: boolean;
  waitMs: number;
}

export interface QuotaStore {
  tryTake(request: TakeRequest): Promise<TakeOutcome>;
}

export interface Dimension {
  name: 'rpm' | 'tpm' | 'rpd';
  subject: string | null;
  params: BucketParams;
  cost: number;
  floor: number;
}

export function dimensionsFor(request: TakeRequest): readonly Dimension[] {
  const { limits, tokens, reserveFraction, subject, subjectShare } = request;
  if (!SUBJECT_PATTERN.test(subject)) {
    throw new Error('Invalid quota subject');
  }
  const make = (
    name: Dimension['name'],
    limit: number,
    windowMs: number,
    cost: number,
    owner: string | null,
  ): Dimension => {
    const capacity = owner === null ? limit : Math.max(1, Math.floor(limit * subjectShare));
    return {
      name,
      subject: owner,
      params: { capacity, refillPerMs: capacity / windowMs },
      cost: owner === null ? cost : Math.min(cost, capacity),
      floor: owner === null ? Math.floor(limit * reserveFraction) : 0,
    };
  };
  return [
    make('rpm', limits.rpm, MS_PER_MINUTE, 1, null),
    make('tpm', limits.tpm, MS_PER_MINUTE, tokens, null),
    make('rpd', limits.rpd, MS_PER_DAY, 1, null),
    make('rpm', limits.rpm, MS_PER_MINUTE, 1, subject),
    make('tpm', limits.tpm, MS_PER_MINUTE, tokens, subject),
    make('rpd', limits.rpd, MS_PER_DAY, 1, subject),
  ];
}

export function dimensionSuffix(dimension: Dimension): string {
  return dimension.subject === null ? dimension.name : `sub:${dimension.subject}:${dimension.name}`;
}

export function createMemoryQuotaStore(): QuotaStore {
  const buckets = new Map<string, BucketState>();
  return {
    async tryTake(request) {
      const dimensions = dimensionsFor(request);
      const results = dimensions.map((dimension) => {
        const key = `${request.provider}:${dimensionSuffix(dimension)}`;
        const state = buckets.get(key) ?? initialBucket(dimension.params, request.now);
        return { key, result: takeFromBucket(state, dimension.params, dimension.cost, dimension.floor, request.now) };
      });
      const denied = results.filter((entry) => !entry.result.granted);
      if (denied.length > 0) {
        return { granted: false, waitMs: Math.max(...denied.map((entry) => entry.result.waitMs)) };
      }
      for (const entry of results) {
        buckets.set(entry.key, entry.result.state);
      }
      return { granted: true, waitMs: 0 };
    },
  };
}

export interface QuotaSchedulerOptions {
  interactiveReserve: number;
  backgroundMaxWaitMs: number;
  workspaceShare: number;
  systemShare: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  onStoreError?: (message: string, error: unknown) => void;
}

export interface AcquireRequest {
  provider: string;
  limits: QuotaLimits;
  tokens: number;
  priority: Priority;
  workspaceId: string | null;
  signal?: AbortSignal;
}

export class QuotaScheduler {
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly fallbackStore: QuotaStore = createMemoryQuotaStore();

  constructor(
    private readonly store: QuotaStore,
    private readonly options: QuotaSchedulerOptions,
  ) {
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms).unref()));
  }

  async acquire(request: AcquireRequest): Promise<void> {
    const isInteractive = request.priority === 'interactive';
    const reserveFraction = isInteractive ? 0 : this.options.interactiveReserve;
    const deadline = this.now() + (isInteractive ? 0 : this.options.backgroundMaxWaitMs);
    const sleep = abortableSleep(this.sleep, request.signal);
    for (;;) {
      throwIfAborted(request.signal);
      const now = this.now();
      const outcome = await this.take({
        provider: request.provider,
        limits: request.limits,
        tokens: request.tokens,
        reserveFraction,
        subject: request.workspaceId ?? SYSTEM_SUBJECT,
        subjectShare: request.workspaceId === null ? this.options.systemShare : this.options.workspaceShare,
        now,
      });
      if (outcome.granted) {
        return;
      }
      if (!Number.isFinite(outcome.waitMs)) {
        throw new QuotaImpossible(request.provider);
      }
      const waitMs = outcome.waitMs;
      if (now + waitMs > deadline) {
        throw new QuotaExhausted(request.provider, waitMs);
      }
      await sleep(waitMs);
    }
  }

  private async take(request: TakeRequest): Promise<TakeOutcome> {
    try {
      return await this.store.tryTake(request);
    } catch (error) {
      this.options.onStoreError?.('Quota store failed, using in-process limits', error);
      return this.fallbackStore.tryTake(request);
    }
  }
}
