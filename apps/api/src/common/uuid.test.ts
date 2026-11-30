import { describe, expect, it } from 'vitest';
import { uuidv7 } from './uuid';

describe('uuidv7', () => {
  it('produces a valid version 7 uuid', () => {
    expect(uuidv7()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('encodes the timestamp in the first 48 bits', () => {
    const now = Date.UTC(2026, 10, 30, 9, 0, 0);

    const id = uuidv7(now);

    expect(Number.parseInt(id.replace(/-/g, '').slice(0, 12), 16)).toBe(now);
  });

  it('sorts by creation time', () => {
    const earlier = uuidv7(1_000_000_000_000);
    const later = uuidv7(1_000_000_000_001);

    expect([later, earlier].sort()).toEqual([earlier, later]);
  });

  it('is unique within the same millisecond', () => {
    const ids = new Set(Array.from({ length: 500 }, () => uuidv7(1_000_000_000_000)));

    expect(ids.size).toBe(500);
  });
});
