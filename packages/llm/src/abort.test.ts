import { describe, expect, test } from 'vitest';
import { abortableSleep, throwIfAborted } from './abort';
import { LlmAborted } from './errors';
import { QuotaScheduler, createMemoryQuotaStore } from './quota';

describe('throwIfAborted', () => {
  test('does nothing without a signal or before an abort', () => {
    expect(() => throwIfAborted(undefined)).not.toThrow();
    expect(() => throwIfAborted(new AbortController().signal)).not.toThrow();
  });

  test('throws LlmAborted after an abort', () => {
    const controller = new AbortController();
    controller.abort();
    expect(() => throwIfAborted(controller.signal)).toThrow(LlmAborted);
  });
});

describe('abortableSleep', () => {
  test('returns the original sleep when there is no signal', () => {
    const sleep = async () => undefined;
    expect(abortableSleep(sleep, undefined)).toBe(sleep);
  });

  test('rejects as soon as the signal aborts during the sleep', async () => {
    const controller = new AbortController();
    const never = () => new Promise<void>(() => undefined);
    const pending = abortableSleep(never, controller.signal)(60_000);
    controller.abort();
    await expect(pending).rejects.toBeInstanceOf(LlmAborted);
  });

  test('resolves normally when the sleep finishes first', async () => {
    const controller = new AbortController();
    await expect(abortableSleep(async () => undefined, controller.signal)(1)).resolves.toBeUndefined();
  });
});

describe('quota acquire with a signal', () => {
  test('stops waiting for a refill when the caller aborts', async () => {
    const controller = new AbortController();
    const scheduler = new QuotaScheduler(createMemoryQuotaStore(), {
      interactiveReserve: 0,
      backgroundMaxWaitMs: 60_000,
      workspaceShare: 1,
      systemShare: 1,
      sleep: () => new Promise<void>(() => undefined),
    });
    const request = {
      provider: 'gemini',
      limits: { rpm: 1, tpm: 1_000, rpd: 100 },
      tokens: 1,
      priority: 'background' as const,
      workspaceId: null,
      signal: controller.signal,
    };
    await scheduler.acquire(request);
    const waiting = scheduler.acquire(request);
    controller.abort();
    await expect(waiting).rejects.toBeInstanceOf(LlmAborted);
  });
});
