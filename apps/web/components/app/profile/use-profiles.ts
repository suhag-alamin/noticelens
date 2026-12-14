'use client';

import * as React from 'react';
import type { CompanyProfileDto } from '@noticelens/shared';
import { describeProfileError } from '@/lib/api/profile-errors';
import { profilesApi } from '@/lib/api/profiles';
import { upsertProfile } from '@/lib/profile-view';

export type ProfilesState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; profiles: readonly CompanyProfileDto[] };

export interface UseProfiles {
  state: ProfilesState;
  reload: () => void;
  save: (profile: CompanyProfileDto) => void;
}

export function useProfiles(workspaceId: string): UseProfiles {
  const [state, setState] = React.useState<ProfilesState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = React.useState(0);

  React.useEffect(() => {
    let isCancelled = false;
    setState({ status: 'loading' });
    profilesApi
      .list(workspaceId)
      .then((page) => {
        if (!isCancelled) setState({ status: 'ready', profiles: page.items });
      })
      .catch((error: unknown) => {
        if (!isCancelled) setState({ status: 'error', message: describeProfileError(error) });
      });
    return () => {
      isCancelled = true;
    };
  }, [workspaceId, reloadKey]);

  const reload = React.useCallback(() => setReloadKey((key) => key + 1), []);
  const save = React.useCallback((profile: CompanyProfileDto) => {
    setState((current) =>
      current.status === 'ready'
        ? { status: 'ready', profiles: upsertProfile(current.profiles, profile) }
        : current,
    );
  }, []);

  return { state, reload, save };
}
