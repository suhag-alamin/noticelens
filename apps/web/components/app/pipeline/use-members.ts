'use client';

import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '@/components/app/workspace-context';
import { workspacesApi } from '@/lib/api/workspaces';

const MEMBERS_STALE_MS = 60_000;

export function useMembers() {
  const { current } = useWorkspace();
  return useQuery({
    queryKey: ['members', current.workspaceId],
    staleTime: MEMBERS_STALE_MS,
    queryFn: async () => (await workspacesApi.listMembers(current.workspaceId)).items,
  });
}
