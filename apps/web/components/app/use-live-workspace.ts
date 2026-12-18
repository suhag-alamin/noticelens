'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '@/components/app/workspace-context';
import { subscribeToWorkspaceEvents } from '@/lib/workspace-events';

export function useLiveWorkspace(): void {
  const { current, user } = useWorkspace();
  const client = useQueryClient();
  const workspaceId = current.workspaceId;
  const userId = user.id;
  React.useEffect(
    () =>
      subscribeToWorkspaceEvents(workspaceId, (event) => {
        if (event.type === 'notification') {
          void client.invalidateQueries({ queryKey: ['notifications', workspaceId] });
          return;
        }
        if (event.type === 'reconnected') {
          void client.invalidateQueries({ queryKey: ['notifications', workspaceId] });
          void client.invalidateQueries({ queryKey: ['pipeline', workspaceId] });
          void client.invalidateQueries({ queryKey: ['pipeline-activity', workspaceId] });
          return;
        }
        if (event.type === 'pipeline') {
          void client.invalidateQueries({ queryKey: ['pipeline-activity', workspaceId, event.itemId] });
          if (event.actorId === userId) return;
          void client.invalidateQueries({ queryKey: ['pipeline', workspaceId] });
          void client.invalidateQueries({ queryKey: ['tender', workspaceId] });
        }
      }),
    [client, workspaceId, userId],
  );
}
