import type {
  BoardItemDto,
  PipelineActivityDto,
  PipelineMoveInput,
} from '@noticelens/shared';
import { apiClient } from './client';
import { required } from './required';

const workspacePath = (workspaceId: string) => `/api/v1/w/${encodeURIComponent(workspaceId)}`;
const itemPath = (workspaceId: string, itemId: string) =>
  `${workspacePath(workspaceId)}/pipeline/${encodeURIComponent(itemId)}`;

export const pipelineApi = {
  board: (workspaceId: string) =>
    required(apiClient.get<BoardItemDto[]>(`${workspacePath(workspaceId)}/pipeline`)),
  move: (workspaceId: string, itemId: string, input: PipelineMoveInput) =>
    required(apiClient.patch<BoardItemDto>(itemPath(workspaceId, itemId), input)),
  history: (workspaceId: string, itemId: string) =>
    required(apiClient.get<PipelineActivityDto[]>(`${itemPath(workspaceId, itemId)}/events`)),
  comment: (workspaceId: string, itemId: string, body: string) =>
    required(
      apiClient.post<PipelineActivityDto>(`${itemPath(workspaceId, itemId)}/comments`, { body }),
    ),
};
