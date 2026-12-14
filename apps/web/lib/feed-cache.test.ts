import type { FeedItemDto, Page } from '@noticelens/shared';
import { describe, expect, it } from 'vitest';
import { patchMatchStatus } from './feed-cache';

function item(id: string): FeedItemDto {
  return { tender: { id: `t-${id}` }, match: { id, status: 'new' } } as unknown as FeedItemDto;
}

const page = (...ids: string[]): Page<FeedItemDto> => ({ items: ids.map(item), nextCursor: null });

describe('patchMatchStatus', () => {
  it('updates one match in a plain page without touching the original', () => {
    const original = page('a', 'b');

    const next = patchMatchStatus(original, 'b', 'dismissed');

    expect(next.items.map((entry) => entry.match.status)).toEqual(['new', 'dismissed']);
    expect(original.items[1]?.match.status).toBe('new');
    expect(next.items[0]).toBe(original.items[0]);
  });

  it('updates a match inside an infinite query cache', () => {
    const cache = { pages: [page('a'), page('b')], pageParams: [undefined, 'c'] };

    const next = patchMatchStatus(cache, 'b', 'saved');

    expect(next.pages[1]?.items[0]?.match.status).toBe('saved');
    expect(next.pages[0]).toBe(cache.pages[0]);
    expect(next.pageParams).toEqual([undefined, 'c']);
  });

  it('returns the same value for an unknown match or an empty cache', () => {
    const original = page('a');

    expect(patchMatchStatus(original, 'zzz', 'seen')).toBe(original);
    expect(patchMatchStatus(undefined, 'a', 'seen')).toBeUndefined();
  });
});
