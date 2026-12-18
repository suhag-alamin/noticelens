'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationListDto } from '@noticelens/shared';
import { useWorkspace } from '@/components/app/workspace-context';
import { notificationsApi } from '@/lib/api/notifications';

const NOTIFICATIONS_STALE_MS = 15_000;

export function useNotifications() {
  const { current } = useWorkspace();
  return useQuery({
    queryKey: ['notifications', current.workspaceId],
    staleTime: NOTIFICATIONS_STALE_MS,
    queryFn: () => notificationsApi.list(current.workspaceId),
  });
}

export function useUnreadCount(): number {
  return useNotifications().data?.unreadCount ?? 0;
}

export function useMarkRead() {
  const { current } = useWorkspace();
  const client = useQueryClient();
  const key = ['notifications', current.workspaceId] as const;
  return useMutation({
    mutationFn: (ids?: readonly string[]) => notificationsApi.markRead(current.workspaceId, ids),
    onMutate: async (ids) => {
      await client.cancelQueries({ queryKey: key });
      const snapshot = client.getQueryData<NotificationListDto>(key);
      client.setQueryData<NotificationListDto>(key, (data) => {
        if (!data) return data;
        const items = data.items.map((item) =>
          !ids || ids.includes(item.id) ? { ...item, isRead: true } : item,
        );
        return { ...data, items, unreadCount: items.filter((item) => !item.isRead).length };
      });
      return { snapshot };
    },
    onError: (_error, _ids, context) => {
      if (context?.snapshot) client.setQueryData(key, context.snapshot);
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
}
