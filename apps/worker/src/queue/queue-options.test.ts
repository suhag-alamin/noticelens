import { QUEUE_CONFIG, QUEUE_NAMES } from '@noticelens/shared';
import { describe, expect, it } from 'vitest';
import { defaultJobOptions } from './queue-options';

describe('defaultJobOptions', () => {
  it.each(QUEUE_NAMES)('mirrors the shared config for %s', (name) => {
    const options = defaultJobOptions(name);
    expect(options.attempts).toBe(QUEUE_CONFIG[name].attempts);
  });

  it('uses exponential backoff when retries are allowed', () => {
    expect(defaultJobOptions('ingest').backoff).toEqual({ type: 'exponential', delay: 2_000 });
    expect(defaultJobOptions('billing').backoff).toEqual({ type: 'exponential', delay: 5_000 });
  });

  it('has no backoff for single attempt queues', () => {
    expect(defaultJobOptions('eval').backoff).toBeUndefined();
  });

  it('bounds retained jobs', () => {
    const options = defaultJobOptions('match');
    expect(options.removeOnComplete).toMatchObject({ count: expect.any(Number) });
    expect(options.removeOnFail).toMatchObject({ age: expect.any(Number) });
  });
});
