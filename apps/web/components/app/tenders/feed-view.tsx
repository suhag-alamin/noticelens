'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Loader2, SlidersHorizontal } from 'lucide-react';
import type { MatchStatus } from '@noticelens/shared';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { BlockSkeleton, ListSkeleton, PageHeader } from '@/components/app/page-header';
import { TenderCard } from '@/components/app/tender-card';
import { useAppStore } from '@/components/app/app-store';
import { getFeed } from '@/lib/mock/matches';
import { getProfile } from '@/lib/mock/profiles';
import { cn } from '@/lib/utils';
import {
  applyFilters,
  countActiveFilters,
  DEFAULT_FILTERS,
  parseFilters,
  toParams,
  type FeedFilters,
  type SearchMode,
  type SortKey,
} from './feed-filters';
import { FilterRail } from './filter-rail';

const PAGE_SIZE = 10;
const LOAD_DELAY_MS = 500;

export function FeedSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <BlockSkeleton className="h-10 w-64" />
      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        <BlockSkeleton className="hidden h-96 lg:block" />
        <ListSkeleton rows={6} />
      </div>
    </div>
  );
}

const SORT_LABELS: Record<SortKey, string> = {
  score: 'Best match',
  deadline: 'Deadline soonest',
  published: 'Newest',
};

export function FeedView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { state } = useAppStore();
  const profile = getProfile(state.profileId);
  const filters = React.useMemo(
    () => parseFilters(new URLSearchParams(params.toString())),
    [params],
  );
  const [queryText, setQueryText] = React.useState(filters.q);
  const [visible, setVisible] = React.useState(PAGE_SIZE);
  const [isLoadingMore, setIsLoadingMore] = React.useState(false);
  const sentinelRef = React.useRef<HTMLDivElement | null>(null);

  const feed = React.useMemo(() => getFeed(state.profileId), [state.profileId]);
  const statusOf = React.useCallback(
    (item: (typeof feed)[number]): MatchStatus =>
      state.matchStatus[item.tender.id] ?? item.match.status,
    [state.matchStatus],
  );
  const results = React.useMemo(
    () => applyFilters(feed, filters, statusOf),
    [feed, filters, statusOf],
  );
  const countryCounts = React.useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of feed)
      counts[item.tender.buyer.country] = (counts[item.tender.buyer.country] ?? 0) + 1;
    return counts;
  }, [feed]);

  const update = React.useCallback(
    (patch: Partial<FeedFilters>) => {
      const next = toParams({ ...filters, ...patch }, new URLSearchParams(params.toString()));
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
      setVisible(PAGE_SIZE);
    },
    [filters, params, pathname, router],
  );

  const shown = results.slice(0, visible);
  const hasMore = visible < results.length;

  const loadMore = React.useCallback(() => {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    window.setTimeout(() => {
      setVisible((current) => current + PAGE_SIZE);
      setIsLoadingMore(false);
    }, LOAD_DELAY_MS);
  }, [hasMore, isLoadingMore]);

  React.useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMore();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadMore]);

  const activeCount = countActiveFilters(filters);
  const rail = (
    <FilterRail
      filters={filters}
      countryCounts={countryCounts}
      onChange={update}
      onReset={() => {
        setQueryText('');
        update({ ...DEFAULT_FILTERS, mode: filters.mode, sort: filters.sort });
      }}
    />
  );

  return (
    <div>
      <PageHeader
        title="Tenders"
        description={`${results.length} open tenders match ${profile.name}`}
      />
      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        <div className="hidden lg:block">{rail}</div>
        <div className="min-w-0">
          <div className="mb-4 flex flex-col gap-3">
            <form
              role="search"
              aria-label="Search tenders"
              onSubmit={(event) => {
                event.preventDefault();
                update({ q: queryText });
              }}
              className="flex gap-2"
            >
              <Input
                type="search"
                aria-label="Search tenders"
                placeholder={
                  filters.mode === 'semantic'
                    ? 'Describe what you are looking for'
                    : 'Search words, buyers, CPV codes'
                }
                value={queryText}
                onChange={(event) => {
                  setQueryText(event.target.value);
                  update({ q: event.target.value });
                }}
              />
              <Button type="submit" variant="secondary">
                Search
              </Button>
            </form>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div
                  role="group"
                  aria-label="Search mode"
                  className="inline-flex overflow-hidden rounded border border-border-strong"
                >
                  {(['keyword', 'semantic'] as const satisfies readonly SearchMode[]).map(
                    (mode) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={filters.mode === mode}
                        onClick={() => update({ mode })}
                        className={cn(
                          'h-11 px-4 text-base capitalize',
                          filters.mode === mode
                            ? 'bg-ink text-surface-raised'
                            : 'bg-surface-raised text-ink hover:bg-surface-sunken',
                        )}
                      >
                        {mode}
                      </button>
                    ),
                  )}
                </div>
                <Sheet>
                  <SheetTrigger asChild>
                    <Button variant="secondary" className="lg:hidden">
                      <SlidersHorizontal aria-hidden /> Filters
                      {activeCount > 0 ? ` (${activeCount})` : ''}
                    </Button>
                  </SheetTrigger>
                  <SheetContent side="bottom">
                    <SheetHeader>
                      <SheetTitle>Filters</SheetTitle>
                      <SheetDescription className="sr-only">
                        Narrow the tender list
                      </SheetDescription>
                    </SheetHeader>
                    <div className="overflow-y-auto">{rail}</div>
                  </SheetContent>
                </Sheet>
              </div>
              <div className="flex items-center gap-2">
                <span id="sort-label" className="text-sm text-ink-muted">
                  Sort
                </span>
                <Select
                  value={filters.sort}
                  onValueChange={(value) => update({ sort: value as SortKey })}
                >
                  <SelectTrigger aria-labelledby="sort-label" className="w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
                      <SelectItem key={key} value={key}>
                        {SORT_LABELS[key]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {filters.mode === 'semantic' ? (
              <p className="text-sm text-ink-muted">
                Semantic search matches meaning across languages, so &quot;cybersecurity&quot; also
                finds notices that say &quot;information security&quot;.
              </p>
            ) : null}
          </div>
          {shown.length === 0 ? (
            <EmptyState
              title="No tenders match these filters"
              description="Lower the minimum score or widen the countries."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQueryText('');
                    update({ ...DEFAULT_FILTERS });
                  }}
                >
                  Reset filters
                </Button>
              }
            />
          ) : (
            <ul className="flex flex-col gap-3" aria-label="Tender results">
              {shown.map((item) => (
                <li key={item.tender.id}>
                  <TenderCard item={item} />
                </li>
              ))}
            </ul>
          )}
          <div ref={sentinelRef} className="flex min-h-16 items-center justify-center py-4">
            {isLoadingMore ? (
              <p role="status" className="flex items-center gap-2 text-sm text-ink-muted">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />{' '}
                Loading more tenders
              </p>
            ) : hasMore ? (
              <Button variant="secondary" onClick={loadMore}>
                Load more ({results.length - shown.length} left)
              </Button>
            ) : shown.length > 0 ? (
              <p className="text-sm text-ink-muted">You have reached the end of the list.</p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
