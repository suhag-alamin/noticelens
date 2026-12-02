import type { BillingSummaryDto, PaidPlanCode, RedirectDto } from '@noticelens/shared';
import { apiClient } from './client';

const BASE = '/api/v1';

async function required<T>(result: Promise<T | null>): Promise<T> {
  const value = await result;
  if (value === null) throw new Error('The server returned an empty response.');
  return value;
}

const billingPath = (workspaceId: string) => `${BASE}/w/${encodeURIComponent(workspaceId)}/billing`;

export const billingApi = {
  summary: (workspaceId: string) =>
    required(apiClient.get<BillingSummaryDto>(billingPath(workspaceId))),
  checkout: (workspaceId: string, planCode: PaidPlanCode) =>
    required(apiClient.post<RedirectDto>(`${billingPath(workspaceId)}/checkout`, { planCode })),
  portal: (workspaceId: string) =>
    required(apiClient.post<RedirectDto>(`${billingPath(workspaceId)}/portal`)),
};
