import type {
  FeedItemDto,
  MatchFeedbackInput,
  MatchStatus,
  Page,
  UpdateMatchStatusInput,
} from '@noticelens/shared';
import { apiClient } from './client';
import { required } from './required';

const workspacePath = (workspaceId: string) =>
  `/api/v1/w/${encodeURIComponent(workspaceId)}`;

export const tendersApi = {
  feed: (workspaceId: string, query: URLSearchParams) =>
    required(
      apiClient.get<Page<FeedItemDto>>(`${workspacePath(workspaceId)}/tenders?${query.toString()}`),
    ),
  updateStatus: (workspaceId: string, matchId: string, status: UpdateMatchStatusInput['status']) =>
    required(
      apiClient.patch<{ status: MatchStatus }>(
        `${workspacePath(workspaceId)}/matches/${encodeURIComponent(matchId)}`,
        { status },
      ),
    ),
  feedback: (workspaceId: string, matchId: string, input: MatchFeedbackInput) =>
    apiClient.post(
      `${workspacePath(workspaceId)}/matches/${encodeURIComponent(matchId)}/feedback`,
      input,
    ),
};
