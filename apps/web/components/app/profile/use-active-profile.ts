'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { CompanyProfileDto } from '@noticelens/shared';
import { useAppStore } from '@/components/app/app-store';
import { useWorkspace } from '@/components/app/workspace-context';
import { profilesApi } from '@/lib/api/profiles';

const PROFILES_STALE_MS = 30_000;

export function useProfileList(workspaceId: string) {
  return useQuery({
    queryKey: ['profiles', workspaceId],
    queryFn: async () => (await profilesApi.list(workspaceId)).items,
    staleTime: PROFILES_STALE_MS,
  });
}

export interface ActiveProfile {
  profile: CompanyProfileDto | null;
  profiles: readonly CompanyProfileDto[];
  isLoading: boolean;
  isError: boolean;
  select: (profileId: string) => void;
}

export function useActiveProfile(): ActiveProfile {
  const { current } = useWorkspace();
  const { state, setProfile } = useAppStore();
  const query = useProfileList(current.workspaceId);
  const profiles = React.useMemo(() => query.data ?? [], [query.data]);
  const profile = profiles.find((entry) => entry.id === state.profileId) ?? profiles[0] ?? null;
  return {
    profile,
    profiles,
    isLoading: query.isPending,
    isError: query.isError,
    select: setProfile,
  };
}
