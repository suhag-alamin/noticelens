import { describe, expect, it } from 'vitest';
import { nextScheduledRun } from './ingest-admin.service';

describe('nextScheduledRun', () => {
  it.each([
    ['2026-12-03T10:00:00.000Z', '2026-12-03T10:07:00.000Z'],
    ['2026-12-03T10:06:59.999Z', '2026-12-03T10:07:00.000Z'],
    ['2026-12-03T10:07:00.000Z', '2026-12-03T11:07:00.000Z'],
    ['2026-12-03T10:42:10.000Z', '2026-12-03T11:07:00.000Z'],
    ['2026-12-03T23:30:00.000Z', '2026-12-04T00:07:00.000Z'],
  ])('after %s the next run is %s', (now, expected) => {
    expect(nextScheduledRun(new Date(now)).toISOString()).toBe(expected);
  });
});
