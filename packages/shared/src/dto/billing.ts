import type { SUB_STATUSES } from '../enums';
import type { EntitlementMetric } from '../entitlements';
import type { PlanCode } from './common';

export interface UsageEntryDto {
  metric: EntitlementMetric;
  used: number;
  limit: number | null;
  periodStart: string;
}

export interface BillingSummaryDto {
  plan: PlanCode;
  planName: string;
  priceCents: number;
  status: (typeof SUB_STATUSES)[number];
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  hasCustomer: boolean;
  seats: { used: number; limit: number };
  usage: UsageEntryDto[];
}

export interface RedirectDto {
  url: string;
}
