import { describe, expect, it } from 'vitest';
import { dayBucket, formatRelative, stageLabel } from './format';

const NOW = new Date('2026-12-18T12:00:00Z');

describe('relative time against a real clock', () => {
  it('formats minutes, hours and days', () => {
    expect(formatRelative('2026-12-18T11:59:30Z', NOW)).toBe('just now');
    expect(formatRelative('2026-12-18T11:30:00Z', NOW)).toBe('30 min ago');
    expect(formatRelative('2026-12-18T09:00:00Z', NOW)).toBe('3 h ago');
    expect(formatRelative('2026-12-16T12:00:00Z', NOW)).toBe('2 days ago');
  });

  it('buckets by age', () => {
    expect(dayBucket('2026-12-18T08:00:00Z', NOW)).toBe('Today');
    expect(dayBucket('2026-12-17T08:00:00Z', NOW)).toBe('Yesterday');
    expect(dayBucket('2026-12-14T12:00:00Z', NOW)).toBe('Earlier this week');
    expect(dayBucket('2026-11-01T12:00:00Z', NOW)).toBe('Older');
  });
});

describe('stageLabel', () => {
  it('labels the database no_bid stage', () => {
    expect(stageLabel('no_bid')).toBe('No-bid');
    expect(stageLabel('preparing')).toBe('Preparing');
  });
});
