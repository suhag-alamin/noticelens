'use client';

import * as React from 'react';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import type { MatchStatus } from '@noticelens/shared';
import { useToast } from '@/components/ui/toast';
import { useWorkspace } from '@/components/app/workspace-context';
import { tendersApi } from '@/lib/api/tenders';
import { patchMatchStatus } from '@/lib/feed-cache';
import { toFeedQuery } from '@/lib/feed-params';
import { DEFAULT_FILTERS, type FeedFilters } from './feed-filters';

const FEED_STALE_MS = 30_000;

export function useFeed(profileId: string | null, filters: FeedFilters) {
  const { current } = useWorkspace();
  const workspaceId = current.workspaceId;
  const params = React.useMemo(
    () => (profileId === null ? null : toFeedQuery(filters, profileId)),
    [profileId, filters],
  );
  return useInfiniteQuery({
    queryKey: ['feed', workspaceId, params?.toString() ?? null],
    enabled: params !== null,
    initialPageParam: undefined as string | undefined,
    staleTime: FEED_STALE_MS,
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams(params ?? undefined);
      if (pageParam) query.set('cursor', pageParam);
      return tendersApi.feed(workspaceId, query);
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

export function useTopMatches(profileId: string | null) {
  const { current } = useWorkspace();
  const workspaceId = current.workspaceId;
  return useQuery({
    queryKey: ['feed', workspaceId, 'top', profileId],
    enabled: profileId !== null,
    staleTime: FEED_STALE_MS,
    queryFn: () => tendersApi.feed(workspaceId, toFeedQuery(DEFAULT_FILTERS, profileId ?? '')),
  });
}

interface StatusVariables {
  matchId: string;
  status: Exclude<MatchStatus, 'new'>;
}

export function useMatchActions() {
  const { current } = useWorkspace();
  const workspaceId = current.workspaceId;
  const client = useQueryClient();
  const { toast } = useToast();
  const feedKey: QueryKey = ['feed', workspaceId];

  const mutation = useMutation({
    mutationFn: ({ matchId, status }: StatusVariables) =>
      tendersApi.updateStatus(workspaceId, matchId, status),
    onMutate: async ({ matchId, status }) => {
      await client.cancelQueries({ queryKey: feedKey });
      const snapshot = client.getQueriesData({ queryKey: feedKey });
      client.setQueriesData({ queryKey: feedKey }, (data: unknown) =>
        patchMatchStatus(data as Parameters<typeof patchMatchStatus>[0], matchId, status),
      );
      return { snapshot };
    },
    onError: (_error, _variables, context) => {
      for (const [key, data] of context?.snapshot ?? []) client.setQueryData(key, data);
      toast({
        title: 'Could not update the tender',
        description: 'Your change was not saved. Try again.',
        tone: 'danger',
      });
    },
    onSettled: () => client.invalidateQueries({ queryKey: feedKey }),
  });

  return {
    setStatus: (matchId: string, status: StatusVariables['status']) =>
      mutation.mutate({ matchId, status }),
  };
}
