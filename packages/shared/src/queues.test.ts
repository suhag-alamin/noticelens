import { describe, expect, it } from 'vitest';
import { QUEUE_CONFIG, QUEUE_NAMES, jobKeySchema } from './queues';

describe('queue config', () => {
  it('defines every queue from the architecture doc', () => {
    expect([...QUEUE_NAMES].sort()).toEqual(
      [
        'alerts',
        'billing',
        'embed',
        'email',
        'enrich',
        'eval',
        'ingest',
        'llm-judge',
        'tender-ai',
        'match',
        'profile',
      ].sort(),
    );
    for (const name of QUEUE_NAMES) {
      expect(QUEUE_CONFIG[name].concurrency).toBeGreaterThan(0);
      expect(QUEUE_CONFIG[name].attempts).toBeGreaterThan(0);
    }
  });

  it('matches documented concurrency and attempts', () => {
    expect(QUEUE_CONFIG.ingest).toMatchObject({ concurrency: 2, attempts: 5 });
    expect(QUEUE_CONFIG.embed).toMatchObject({ concurrency: 1, attempts: 3 });
    expect(QUEUE_CONFIG.match).toMatchObject({ concurrency: 4, attempts: 3 });
    expect(QUEUE_CONFIG.profile).toMatchObject({ concurrency: 2, attempts: 3 });
    expect(QUEUE_CONFIG.billing).toMatchObject({ concurrency: 1, attempts: 10 });
    expect(QUEUE_CONFIG.eval).toMatchObject({ concurrency: 1, attempts: 1 });
    expect(QUEUE_CONFIG.email).toMatchObject({ concurrency: 4, attempts: 5 });
  });

  it('validates job keys', () => {
    expect(jobKeySchema.safeParse('ingest.2026-01-01T10').success).toBe(true);
    expect(jobKeySchema.safeParse('enrich.abc.summary.v3').success).toBe(true);
    expect(jobKeySchema.safeParse('').success).toBe(false);
    expect(jobKeySchema.safeParse('has space').success).toBe(false);
  });

  it('rejects keys BullMQ cannot use as job ids', () => {
    expect(jobKeySchema.safeParse('enrich:abc:summary:v3').success).toBe(false);
    expect(jobKeySchema.safeParse('12345').success).toBe(false);
  });
});
