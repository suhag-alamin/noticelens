import type { Logger } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { EmbeddingsWarmup } from './embeddings-warmup';

const logger = () => ({ info: vi.fn(), error: vi.fn() }) as unknown as Logger & { info: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

describe('EmbeddingsWarmup', () => {
  it('warms the model on bootstrap and logs the duration', async () => {
    const log = logger();
    const warm = vi.fn().mockResolvedValue(undefined);
    await new EmbeddingsWarmup(log, warm).onApplicationBootstrap();
    expect(warm).toHaveBeenCalledOnce();
    expect(log.info).toHaveBeenCalled();
  });

  it('logs and keeps the worker running when warm-up fails', async () => {
    const log = logger();
    const warm = vi.fn().mockRejectedValue(new Error('offline'));
    await expect(new EmbeddingsWarmup(log, warm).onApplicationBootstrap()).resolves.toBeUndefined();
    expect(log.error).toHaveBeenCalled();
  });
});
