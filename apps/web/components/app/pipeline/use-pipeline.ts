'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BoardItemDto, PipelineMoveInput } from '@noticelens/shared';
import { useToast } from '@/components/ui/toast';
import { useWorkspace } from '@/components/app/workspace-context';
import { ApiClientError } from '@/lib/api/client';
import { pipelineApi } from '@/lib/api/pipeline';
import { tenderDetailApi } from '@/lib/api/tender-detail';
import { conflictMessage, moveRequest, placeItem, type Placement } from '@/lib/pipeline-board';

const BOARD_STALE_MS = 10_000;
const PAYMENT_REQUIRED = 402;

export function isPlanBlocked(error: unknown): boolean {
  return error instanceof ApiClientError && error.status === PAYMENT_REQUIRED;
}

export function usePipelineBoard() {
  const { current } = useWorkspace();
  return useQuery({
    queryKey: ['pipeline', current.workspaceId],
    staleTime: BOARD_STALE_MS,
    queryFn: () => pipelineApi.board(current.workspaceId),
    retry: (count, error) => !isPlanBlocked(error) && count < 2,
  });
}

interface MoveVariables {
  itemId: string;
  input: PipelineMoveInput;
  snapshot: BoardItemDto[] | undefined;
}

export function useSavedTenderIds(): ReadonlySet<string> {
  const { current } = useWorkspace();
  const query = useQuery({
    queryKey: ['pipeline', current.workspaceId],
    staleTime: BOARD_STALE_MS,
    queryFn: () => pipelineApi.board(current.workspaceId),
    retry: (count, error) => !isPlanBlocked(error) && count < 2,
    refetchOnMount: (state) => state.state.status !== 'error',
  });
  return React.useMemo(() => new Set((query.data ?? []).map((item) => item.tenderId)), [query.data]);
}

export function useBoardActions() {
  const { current } = useWorkspace();
  const workspaceId = current.workspaceId;
  const client = useQueryClient();
  const { toast } = useToast();
  const key = ['pipeline', workspaceId] as const;

  const move = useMutation({
    mutationFn: ({ itemId, input }: MoveVariables) => pipelineApi.move(workspaceId, itemId, input),
    onSuccess: (item) => {
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: ['pipeline-activity', workspaceId, item.id] });
    },
    onError: (error, variables) => {
      if (variables.snapshot) client.setQueryData(key, variables.snapshot);
      const message = conflictMessage(error);
      toast({
        title: message ?? 'Could not move the card',
        description: message ? 'The board was refreshed.' : 'Your change was not saved. Try again.',
        tone: message ? 'neutral' : 'danger',
      });
      void client.invalidateQueries({ queryKey: key });
    },
  });

  const place = (itemId: string, placement: Placement) => {
    const snapshot = client.getQueryData<BoardItemDto[]>(key);
    const input = moveRequest(snapshot ?? [], itemId, placement);
    if (!input || !snapshot) return;
    client.setQueryData<BoardItemDto[]>(key, placeItem(snapshot, itemId, placement));
    move.mutate({ itemId, input, snapshot });
  };

  const assign = (itemId: string, assigneeId: string | null) => {
    const snapshot = client.getQueryData<BoardItemDto[]>(key);
    const item = snapshot?.find((entry) => entry.id === itemId);
    if (!item) return;
    move.mutate({ itemId, input: { version: item.version, assigneeId }, snapshot: undefined });
  };

  return { place, assign, isMoving: move.isPending };
}

export function useSaveToPipeline() {
  const { current } = useWorkspace();
  const workspaceId = current.workspaceId;
  const client = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (input: { tenderId: string; profileId: string | null }) =>
      tenderDetailApi.saveToPipeline(workspaceId, input.tenderId, input.profileId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['pipeline', workspaceId] });
      toast({ title: 'Saved to pipeline', description: 'Find it in Watching.', tone: 'success' });
    },
    onError: (error) =>
      toast({
        title: isPlanBlocked(error) ? 'Pipeline is not on your plan' : 'Could not save the tender',
        description: isPlanBlocked(error)
          ? 'Upgrade to Pro to track tenders with your team.'
          : 'Your change was not saved. Try again.',
        tone: 'danger',
      }),
  });
}
