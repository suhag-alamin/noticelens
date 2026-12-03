import { describe, expect, test, vi } from 'vitest';
import { QuotaExhausted, QuotaImpossible } from './errors';
import { QuotaScheduler, createMemoryQuotaStore } from './quota';

const limits = { rpm: 10, tpm: 1_000, rpd: 100 };

function setup(maxWait = 5_000) {
  const clock = { now: 0 };
  const sleep = vi.fn(async (ms: number) => {
    clock.now += ms;
  });
  const scheduler = new QuotaScheduler(createMemoryQuotaStore(), {
    interactiveReserve: 0.2,
    backgroundMaxWaitMs: maxWait,
    now: () => clock.now,
    sleep,
  });
  return { clock, sleep, scheduler };
}

const take = (priority: 'interactive' | 'background', tokens = 10) => ({
  provider: 'gemini',
  limits,
  tokens,
  priority,
});

describe('QuotaScheduler', () => {
  test('grants requests while tokens remain', async () => {
    const { scheduler } = setup();
    await expect(scheduler.acquire(take('interactive'))).resolves.toBeUndefined();
  });

  test('interactive requests fail fast with QuotaExhausted when the bucket is empty', async () => {
    const { scheduler, sleep } = setup();
    for (let i = 0; i < 10; i += 1) {
      await scheduler.acquire(take('interactive'));
    }
    await expect(scheduler.acquire(take('interactive'))).rejects.toBeInstanceOf(QuotaExhausted);
    expect(sleep).not.toHaveBeenCalled();
  });

  test('background requests leave the reserve for interactive callers', async () => {
    const { scheduler } = setup(0);
    for (let i = 0; i < 8; i += 1) {
      await scheduler.acquire(take('background'));
    }
    await expect(scheduler.acquire(take('background'))).rejects.toBeInstanceOf(QuotaExhausted);
    await expect(scheduler.acquire(take('interactive'))).resolves.toBeUndefined();
  });

  test('background requests wait for a refill within the allowed window', async () => {
    const { scheduler, sleep, clock } = setup(10_000);
    for (let i = 0; i < 8; i += 1) {
      await scheduler.acquire(take('background'));
    }
    await scheduler.acquire(take('background'));
    expect(sleep).toHaveBeenCalled();
    expect(clock.now).toBeGreaterThan(0);
    expect(clock.now).toBeLessThanOrEqual(10_000);
  });

  test('background requests throw once the wait would exceed the window', async () => {
    const { scheduler, sleep } = setup(1_000);
    for (let i = 0; i < 8; i += 1) {
      await scheduler.acquire(take('background'));
    }
    await expect(scheduler.acquire(take('background'))).rejects.toMatchObject({ retryAfterMs: expect.any(Number) });
    expect(sleep).not.toHaveBeenCalled();
  });

  test('a request larger than the token capacity is reported as impossible, not deferrable', async () => {
    const { scheduler } = setup(0);
    await expect(scheduler.acquire(take('interactive', 5_000))).rejects.toBeInstanceOf(QuotaImpossible);
  });

  test('falls back to in-process limits when the shared store fails', async () => {
    const onStoreError = vi.fn();
    const scheduler = new QuotaScheduler(
      {
        async tryTake() {
          throw new Error('redis down');
        },
      },
      { interactiveReserve: 0.2, backgroundMaxWaitMs: 0, onStoreError },
    );
    await expect(scheduler.acquire(take('interactive'))).resolves.toBeUndefined();
    expect(onStoreError).toHaveBeenCalledOnce();
  });

  test('providers have independent buckets', async () => {
    const { scheduler } = setup();
    for (let i = 0; i < 10; i += 1) {
      await scheduler.acquire(take('interactive'));
    }
    await expect(scheduler.acquire({ ...take('interactive'), provider: 'groq' })).resolves.toBeUndefined();
  });
});
