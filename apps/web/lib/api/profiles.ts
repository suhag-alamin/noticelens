import type {
  CompanyProfileDto,
  CreateProfileInput,
  ExtractRequest,
  FileDto,
  JobEventDto,
  JobStatusDto,
  Page,
  UpdateProfileInput,
} from '@noticelens/shared';
import { apiClient } from './client';

const BASE = '/api/v1';

async function required<T>(result: Promise<T | null>): Promise<T> {
  const value = await result;
  if (value === null) throw new Error('The server returned an empty response.');
  return value;
}

const workspacePath = (workspaceId: string) => `${BASE}/w/${encodeURIComponent(workspaceId)}`;

export const filesApi = {
  upload: (workspaceId: string, file: File) => {
    const form = new FormData();
    form.set('file', file, file.name);
    return required(apiClient.postForm<FileDto>(`${workspacePath(workspaceId)}/files`, form));
  },
};

export const profilesApi = {
  list: (workspaceId: string) =>
    required(apiClient.get<Page<CompanyProfileDto>>(`${workspacePath(workspaceId)}/profiles`)),
  get: (workspaceId: string, profileId: string) =>
    required(
      apiClient.get<CompanyProfileDto>(
        `${workspacePath(workspaceId)}/profiles/${encodeURIComponent(profileId)}`,
      ),
    ),
  create: (workspaceId: string, input: CreateProfileInput) =>
    required(apiClient.post<CompanyProfileDto>(`${workspacePath(workspaceId)}/profiles`, input)),
  update: (workspaceId: string, profileId: string, input: UpdateProfileInput) =>
    required(
      apiClient.put<CompanyProfileDto>(
        `${workspacePath(workspaceId)}/profiles/${encodeURIComponent(profileId)}`,
        input,
      ),
    ),
  remove: (workspaceId: string, profileId: string) =>
    apiClient.delete(`${workspacePath(workspaceId)}/profiles/${encodeURIComponent(profileId)}`),
  extract: (workspaceId: string, request: ExtractRequest) =>
    required(
      apiClient.post<{ jobId: string }>(`${workspacePath(workspaceId)}/profiles/extract`, request),
    ),
  job: (workspaceId: string, jobId: string) =>
    required(
      apiClient.get<JobStatusDto>(
        `${workspacePath(workspaceId)}/jobs/${encodeURIComponent(jobId)}`,
      ),
    ),
};

export function subscribeToJobEvents(
  workspaceId: string,
  onEvent: (job: JobStatusDto) => void,
): () => void {
  if (typeof EventSource === 'undefined') return () => undefined;
  const source = new EventSource(`${workspacePath(workspaceId)}/events`);
  source.addEventListener('job', (message) => {
    try {
      const event = JSON.parse((message as MessageEvent<string>).data) as JobEventDto;
      onEvent(event.job);
    } catch {
      return;
    }
  });
  return () => source.close();
}

export function jobWaitDeps(workspaceId: string) {
  return {
    fetchStatus: (jobId: string) => profilesApi.job(workspaceId, jobId),
    subscribe: (onEvent: (job: JobStatusDto) => void) => subscribeToJobEvents(workspaceId, onEvent),
  };
}
