import type {
  InviteCreateInput,
  InviteDto,
  InvitePreviewDto,
  MemberDto,
  MemberRole,
  Page,
  UpdateWorkspaceInput,
  CreateWorkspaceInput,
  WorkspaceDetailDto,
} from '@noticelens/shared';
import { apiClient } from './client';

const BASE = '/api/v1';

async function required<T>(result: Promise<T | null>): Promise<T> {
  const value = await result;
  if (value === null) throw new Error('The server returned an empty response.');
  return value;
}

const workspacePath = (workspaceId: string) => `${BASE}/w/${encodeURIComponent(workspaceId)}`;

export const workspacesApi = {
  create: (input: CreateWorkspaceInput) =>
    required(apiClient.post<WorkspaceDetailDto>(`${BASE}/workspaces`, input)),
  get: (workspaceId: string) => required(apiClient.get<WorkspaceDetailDto>(workspacePath(workspaceId))),
  update: (workspaceId: string, input: UpdateWorkspaceInput) =>
    required(apiClient.patch<WorkspaceDetailDto>(workspacePath(workspaceId), input)),
  remove: (workspaceId: string) => apiClient.delete(workspacePath(workspaceId)),
  listMembers: (workspaceId: string) =>
    required(apiClient.get<Page<MemberDto>>(`${workspacePath(workspaceId)}/members?limit=100`)),
  changeRole: (workspaceId: string, userId: string, role: MemberRole) =>
    apiClient.patch(`${workspacePath(workspaceId)}/members/${encodeURIComponent(userId)}`, { role }),
  removeMember: (workspaceId: string, userId: string) =>
    apiClient.delete(`${workspacePath(workspaceId)}/members/${encodeURIComponent(userId)}`),
  listInvites: (workspaceId: string) =>
    required(apiClient.get<Page<InviteDto>>(`${workspacePath(workspaceId)}/invites?limit=100`)),
  createInvite: (workspaceId: string, input: InviteCreateInput) =>
    required(apiClient.post<InviteDto>(`${workspacePath(workspaceId)}/invites`, input)),
  revokeInvite: (workspaceId: string, inviteId: string) =>
    apiClient.delete(`${workspacePath(workspaceId)}/invites/${encodeURIComponent(inviteId)}`),
  previewInvite: (token: string) =>
    required(apiClient.get<InvitePreviewDto>(`${BASE}/invites/${encodeURIComponent(token)}`)),
  acceptInvite: (token: string) =>
    required(apiClient.post<WorkspaceDetailDto>(`${BASE}/invites/${encodeURIComponent(token)}/accept`)),
};
