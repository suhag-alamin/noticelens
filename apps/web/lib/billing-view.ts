import type { BillingSummaryDto, EntitlementMetric, PaidPlanCode } from '@noticelens/shared';

export const PAID_PLANS: readonly { code: PaidPlanCode; name: string }[] = [
  { code: 'pro', name: 'Pro' },
  { code: 'team', name: 'Team' },
];

const USAGE_LABELS: Record<EntitlementMetric, { label: string; period: string }> = {
  chat_questions: { label: 'Ask this tender questions', period: 'today' },
  bid_assist: { label: 'Bid/no-bid assistant', period: 'this month' },
  alerts: { label: 'Alerts', period: 'total' },
};

export interface UsageRow {
  key: string;
  label: string;
  period: string;
  used: number;
  limit: number | null;
}

export function usageRows(summary: BillingSummaryDto): UsageRow[] {
  const metrics = summary.usage.map((entry) => ({
    key: entry.metric,
    ...USAGE_LABELS[entry.metric],
    used: entry.used,
    limit: entry.limit,
  }));
  return [{ key: 'seats', label: 'Seats', period: 'total', ...summary.seats }, ...metrics];
}

export function usagePercent(row: UsageRow): number {
  if (!row.limit) return 0;
  return Math.min(100, Math.round((row.used / row.limit) * 100));
}

export function isPaid(summary: BillingSummaryDto): boolean {
  return summary.plan !== 'free';
}

export function parsePaidPlan(value: string | null): PaidPlanCode | null {
  return PAID_PLANS.find((plan) => plan.code === value)?.code ?? null;
}

export function formatPrice(priceCents: number): string {
  return `EUR ${(priceCents / 100).toFixed(0)}`;
}
