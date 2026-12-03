import { describe, expect, test, vi } from 'vitest';
import { deferJob } from './defer';
import { QuotaDeferred } from './errors';

class FakeDelayedError extends Error {}

describe('deferJob', () => {
  test('moves the job to the delayed set and throws the delayed marker', async () => {
    const job = { moveToDelayed: vi.fn().mockResolvedValue(undefined) };
    await expect(deferJob(job, 'tok', new QuotaDeferred(5_000), FakeDelayedError, 1_000)).rejects.toBeInstanceOf(
      FakeDelayedError,
    );
    expect(job.moveToDelayed).toHaveBeenCalledWith(6_000, 'tok');
  });
});
