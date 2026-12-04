import type {
  BackfillAcceptedDto,
  IngestFailureDto,
  IngestHealthDto,
  IngestRunDto,
  Page,
  PipelineCountsDto,
} from '@noticelens/shared';
import { apiClient } from './client';

const BASE = '/api/v1/admin/ingest';

export type FailureState = 'open' | 'dead_lettered' | 'resolved';

async function required<T>(result: Promise<T | null>): Promise<T> {
  const value = await result;
  if (value === null) throw new Error('The server returned an empty response.');
  return value;
}

function pageQuery(cursor: string | null, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams(extra);
  if (cursor) params.set('cursor', cursor);
  const text = params.toString();
  return text ? `?${text}` : '';
}

export const ingestionApi = {
  health: () => required(apiClient.get<IngestHealthDto>(`${BASE}/health`)),
  pipeline: () => required(apiClient.get<PipelineCountsDto>(`${BASE}/pipeline`)),
  runs: (cursor: string | null = null) =>
    required(apiClient.get<Page<IngestRunDto>>(`${BASE}/runs${pageQuery(cursor)}`)),
  failures: (state: FailureState, cursor: string | null = null) =>
    required(
      apiClient.get<Page<IngestFailureDto>>(`${BASE}/failures${pageQuery(cursor, { state })}`),
    ),
  retry: (id: string) =>
    required(
      apiClient.post<{ accepted: true }>(`${BASE}/failures/${encodeURIComponent(id)}/retry`),
    ),
  backfill: (from: string, to: string) =>
    required(apiClient.post<BackfillAcceptedDto>(`${BASE}/backfill`, { from, to })),
};
