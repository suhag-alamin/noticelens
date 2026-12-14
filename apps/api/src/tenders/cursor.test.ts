import { describe, expect, it } from 'vitest';
import { decodeCursor, decodeOffsetCursor, encodeCursor } from './cursor';

describe('cursors', () => {
  it('round trips a keyset cursor', () => {
    const id = crypto.randomUUID();
    expect(decodeCursor(encodeCursor({ k: '81.50', id }))).toEqual({ k: '81.50', id });
    expect(decodeCursor(encodeCursor({ k: null, id }))).toEqual({ k: null, id });
  });

  it('round trips an offset cursor', () => {
    expect(decodeOffsetCursor(encodeCursor({ o: 40 }))).toBe(40);
  });

  it('rejects garbage and the wrong cursor kind', () => {
    expect(decodeCursor('not-a-cursor')).toBeNull();
    expect(decodeCursor(encodeCursor({ o: 1 }))).toBeNull();
    expect(decodeOffsetCursor(encodeCursor({ k: 'x', id: crypto.randomUUID() }))).toBeNull();
  });
});
