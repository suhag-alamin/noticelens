import type {
  BidAssistResultDto,
  DecisionBody,
  SimilarTenderDto,
  TenderDetailDto,
  WorkspaceEventDto,
} from '@noticelens/shared';
import { apiClient } from './client';
import { required } from './required';

const workspacePath = (workspaceId: string) => `/api/v1/w/${encodeURIComponent(workspaceId)}`;
const tenderPath = (workspaceId: string, tenderId: string) =>
  `${workspacePath(workspaceId)}/tenders/${encodeURIComponent(tenderId)}`;

export type BidAssistResponse =
  | { status: 'ready'; result: BidAssistResultDto }
  | { status: 'queued'; jobId: string };

export interface PipelineItemResponse {
  id: string;
  tenderId: string;
  profileId: string | null;
  stage: string;
}

export const tenderDetailApi = {
  detail: (workspaceId: string, tenderId: string, profileId: string | null) =>
    required(
      apiClient.get<TenderDetailDto>(
        `${tenderPath(workspaceId, tenderId)}${profileId ? `?profileId=${encodeURIComponent(profileId)}` : ''}`,
      ),
    ),
  similar: (workspaceId: string, tenderId: string) =>
    required(apiClient.get<SimilarTenderDto[]>(`${tenderPath(workspaceId, tenderId)}/similar`)),
  bidAssist: (workspaceId: string, tenderId: string, profileId: string) =>
    required(
      apiClient.post<BidAssistResponse>(`${tenderPath(workspaceId, tenderId)}/bid-assist`, {
        profileId,
      }),
    ),
  saveToPipeline: (workspaceId: string, tenderId: string, profileId: string | null) =>
    required(
      apiClient.post<PipelineItemResponse>(`${workspacePath(workspaceId)}/pipeline`, {
        tenderId,
        ...(profileId ? { profileId } : {}),
      }),
    ),
  decide: (workspaceId: string, itemId: string, body: DecisionBody) =>
    required(
      apiClient.put<{ decision: string; reason: string }>(
        `${workspacePath(workspaceId)}/pipeline/${encodeURIComponent(itemId)}/decision`,
        body,
      ),
    ),
};

export function subscribeToTenderEvents(
  workspaceId: string,
  onEvent: (event: Extract<WorkspaceEventDto, { type: 'tender' }>) => void,
): () => void {
  if (typeof EventSource === 'undefined') return () => undefined;
  const source = new EventSource(`${workspacePath(workspaceId)}/events`);
  source.addEventListener('tender', (message) => {
    try {
      onEvent(
        JSON.parse((message as MessageEvent<string>).data) as Extract<
          WorkspaceEventDto,
          { type: 'tender' }
        >,
      );
    } catch {
      return;
    }
  });
  return () => source.close();
}
