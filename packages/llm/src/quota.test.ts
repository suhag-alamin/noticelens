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
    workspaceShare: 1,
    systemShare: 1,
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
  workspaceId: null,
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
      { interactiveReserve: 0.2, backgroundMaxWaitMs: 0, workspaceShare: 1, systemShare: 1, onStoreError },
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

  test('a workspace is limited to its share and other workspaces are unaffected', async () => {
    const scheduler = new QuotaScheduler(createMemoryQuotaStore(), {
      interactiveReserve: 0,
      backgroundMaxWaitMs: 0,
      workspaceShare: 0.3,
      systemShare: 0.5,
    });
    const forWorkspace = (workspaceId: string | null) => ({ ...take('interactive'), workspaceId });
    for (let i = 0; i < 3; i += 1) {
      await scheduler.acquire(forWorkspace('ws-a'));
    }
    await expect(scheduler.acquire(forWorkspace('ws-a'))).rejects.toBeInstanceOf(QuotaExhausted);
    await expect(scheduler.acquire(forWorkspace('ws-b'))).resolves.toBeUndefined();
  });

  test('system calls use their own share', async () => {
    const scheduler = new QuotaScheduler(createMemoryQuotaStore(), {
      interactiveReserve: 0,
      backgroundMaxWaitMs: 0,
      workspaceShare: 0.1,
      systemShare: 0.5,
    });
    for (let i = 0; i < 5; i += 1) {
      await scheduler.acquire({ ...take('interactive'), workspaceId: null });
    }
    await expect(scheduler.acquire({ ...take('interactive'), workspaceId: null })).rejects.toBeInstanceOf(
      QuotaExhausted,
    );
  });

  test('a request above the workspace token share is clamped to it, so it is still served', async () => {
    const scheduler = new QuotaScheduler(createMemoryQuotaStore(), {
      interactiveReserve: 0,
      backgroundMaxWaitMs: 0,
      workspaceShare: 0.1,
      systemShare: 0.5,
    });
    const big = { ...take('interactive', 500), workspaceId: 'ws-a' };
    await expect(scheduler.acquire(big)).resolves.toBeUndefined();
    await expect(scheduler.acquire(big)).rejects.toBeInstanceOf(QuotaExhausted);
    await expect(scheduler.acquire({ ...big, workspaceId: 'ws-b' })).resolves.toBeUndefined();
  });

  test('a request above the provider capacity is still impossible', async () => {
    const scheduler = new QuotaScheduler(createMemoryQuotaStore(), {
      interactiveReserve: 0,
      backgroundMaxWaitMs: 0,
      workspaceShare: 0.1,
      systemShare: 0.5,
    });
    await expect(scheduler.acquire({ ...take('interactive', 5_000), workspaceId: 'ws-a' })).rejects.toBeInstanceOf(
      QuotaImpossible,
    );
  });
});
