import type { NotificationListDto } from '@noticelens/shared';
import { apiClient } from './client';
import { required } from './required';

const base = (workspaceId: string) => `/api/v1/w/${encodeURIComponent(workspaceId)}/notifications`;

export const notificationsApi = {
  list: (workspaceId: string, cursor?: string) =>
    required(
      apiClient.get<NotificationListDto>(
        `${base(workspaceId)}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
      ),
    ),
  markRead: (workspaceId: string, ids?: readonly string[]) =>
    required(
      apiClient.post<{ unreadCount: number }>(`${base(workspaceId)}/read`, ids ? { ids } : {}),
    ),
};
