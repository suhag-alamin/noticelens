'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BidAssistChoice, TenderDetailDto } from '@noticelens/shared';
import { useToast } from '@/components/ui/toast';
import { useWorkspace } from '@/components/app/workspace-context';
import { subscribeToTenderEvents, tenderDetailApi } from '@/lib/api/tender-detail';

const DETAIL_STALE_MS = 15_000;
const PENDING_REFETCH_MS = 8_000;

function isPending(detail: TenderDetailDto | undefined): boolean {
  if (!detail) return false;
  return (
    detail.tender.summary === null ||
    detail.checklistStatus === 'pending' ||
    detail.bidAssistPending
  );
}

export function useTenderDetail(tenderId: string, profileId: string | null) {
  const { current } = useWorkspace();
  const workspaceId = current.workspaceId;
  return useQuery({
    queryKey: ['tender', workspaceId, tenderId, profileId],
    staleTime: DETAIL_STALE_MS,
    queryFn: () => tenderDetailApi.detail(workspaceId, tenderId, profileId),
    refetchInterval: (query) => (isPending(query.state.data) ? PENDING_REFETCH_MS : false),
  });
}

export function useSimilarTenders(tenderId: string) {
  const { current } = useWorkspace();
  return useQuery({
    queryKey: ['tender-similar', current.workspaceId, tenderId],
    staleTime: DETAIL_STALE_MS,
    queryFn: () => tenderDetailApi.similar(current.workspaceId, tenderId),
  });
}

export function useTenderEvents(tenderId: string): void {
  const { current } = useWorkspace();
  const client = useQueryClient();
  const workspaceId = current.workspaceId;
  React.useEffect(
    () =>
      subscribeToTenderEvents(workspaceId, (event) => {
        if (event.tenderId !== tenderId) return;
        void client.invalidateQueries({ queryKey: ['tender', workspaceId, tenderId] });
      }),
    [client, workspaceId, tenderId],
  );
}

export function useDetailActions(tenderId: string, profileId: string | null) {
  const { current } = useWorkspace();
  const workspaceId = current.workspaceId;
  const client = useQueryClient();
  const { toast } = useToast();
  const refresh = () => client.invalidateQueries({ queryKey: ['tender', workspaceId, tenderId] });
  const fail = (title: string) => () =>
    toast({ title, description: 'Your change was not saved. Try again.', tone: 'danger' });

  const save = useMutation({
    mutationFn: () => tenderDetailApi.saveToPipeline(workspaceId, tenderId, profileId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['pipeline', workspaceId] });
      return refresh();
    },
    onError: fail('Could not save the tender'),
  });

  const bidAssist = useMutation({
    mutationFn: () => {
      if (profileId === null) throw new Error('Select a profile first.');
      return tenderDetailApi.bidAssist(workspaceId, tenderId, profileId);
    },
    onSuccess: refresh,
  });

  const decide = useMutation({
    mutationFn: async (input: { decision: BidAssistChoice; reason: string }) => {
      const item = await tenderDetailApi.saveToPipeline(workspaceId, tenderId, profileId);
      return tenderDetailApi.decide(workspaceId, item.id, input);
    },
    onSuccess: () => {
      toast({ title: 'Decision recorded', tone: 'success' });
      return refresh();
    },
    onError: fail('Could not record the decision'),
  });

  return { save, bidAssist, decide };
}
