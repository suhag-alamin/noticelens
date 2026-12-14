import { describe, expect, it } from 'vitest';
import { chunkIds } from './embed-profile';

describe('chunkIds', () => {
  it('splits ids into batches of the given size', () => {
    expect(chunkIds(['a', 'b', 'c', 'd', 'e'], 2)).toEqual([['a', 'b'], ['c', 'd'], ['e']]);
  });

  it('returns no batches for no ids', () => {
    expect(chunkIds([], 200)).toEqual([]);
  });
});
