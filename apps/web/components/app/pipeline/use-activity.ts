'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/toast';
import { useWorkspace } from '@/components/app/workspace-context';
import { pipelineApi } from '@/lib/api/pipeline';

export function useActivity(itemId: string) {
  const { current } = useWorkspace();
  return useQuery({
    queryKey: ['pipeline-activity', current.workspaceId, itemId],
    queryFn: () => pipelineApi.history(current.workspaceId, itemId),
  });
}

export function useAddComment(itemId: string) {
  const { current } = useWorkspace();
  const client = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (body: string) => pipelineApi.comment(current.workspaceId, itemId, body),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ['pipeline-activity', current.workspaceId, itemId] }),
    onError: () =>
      toast({
        title: 'Could not post the comment',
        description: 'Your comment was not saved. Try again.',
        tone: 'danger',
      }),
  });
}
