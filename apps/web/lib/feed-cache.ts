import type { FeedItemDto, MatchStatus, Page } from '@noticelens/shared';

interface InfinitePages {
  pages: Array<Page<FeedItemDto>>;
  pageParams: unknown[];
}

type FeedCache = Page<FeedItemDto> | InfinitePages;

function patchPage(page: Page<FeedItemDto>, matchId: string, status: MatchStatus): Page<FeedItemDto> {
  if (!page.items.some((item) => item.match.id === matchId)) return page;
  return {
    ...page,
    items: page.items.map((item) =>
      item.match.id === matchId ? { ...item, match: { ...item.match, status } } : item,
    ),
  };
}

function isInfinite(data: FeedCache): data is InfinitePages {
  return 'pages' in data;
}

export function patchMatchStatus<T extends FeedCache | undefined>(
  data: T,
  matchId: string,
  status: MatchStatus,
): T {
  if (!data) return data;
  const cache: FeedCache = data;
  if (isInfinite(cache)) {
    return { ...cache, pages: cache.pages.map((page) => patchPage(page, matchId, status)) } as T;
  }
  return patchPage(cache, matchId, status) as T;
}
