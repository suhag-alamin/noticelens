import { z } from 'zod';
import { jobKeySchema } from './queues';

export const ENTITLEMENT_METRICS = ['chat_questions', 'bid_assist', 'alerts'] as const;
export type EntitlementMetric = (typeof ENTITLEMENT_METRICS)[number];

export const entitlementMetricSchema = z.enum(ENTITLEMENT_METRICS);

export const planLimitsSchema = z.object({
  profiles: z.number().int().nonnegative(),
  seats: z.number().int().nonnegative(),
  alerts: z.number().int().nonnegative().nullable(),
  askPerDay: z.number().int().nonnegative().nullable(),
  bidAssistPerMonth: z.number().int().nonnegative().nullable(),
  pipeline: z.boolean(),
  insights: z.enum(['basic', 'full']),
});

export type PlanLimits = z.infer<typeof planLimitsSchema>;

type UsageLimitKey = 'alerts' | 'askPerDay' | 'bidAssistPerMonth';
type UsagePeriod = 'day' | 'month' | 'lifetime';

const METRIC_CONFIG: Readonly<
  Record<EntitlementMetric, { limitKey: UsageLimitKey; period: UsagePeriod }>
> = {
  chat_questions: { limitKey: 'askPerDay', period: 'day' },
  bid_assist: { limitKey: 'bidAssistPerMonth', period: 'month' },
  alerts: { limitKey: 'alerts', period: 'lifetime' },
};

const LIFETIME_PERIOD_START = '1970-01-01';

export function limitFor(limits: PlanLimits, metric: EntitlementMetric): number | null {
  return limits[METRIC_CONFIG[metric].limitKey];
}

export function periodStartFor(metric: EntitlementMetric, now: Date): string {
  const period = METRIC_CONFIG[metric].period;
  if (period === 'lifetime') return LIFETIME_PERIOD_START;
  const day = now.toISOString().slice(0, 10);
  return period === 'month' ? `${day.slice(0, 8)}01` : day;
}

export function stripeEventJobKey(eventId: string): string {
  return jobKeySchema.parse(`stripe-${eventId}`);
}

export function entitlementCacheKey(prefix: string, workspaceId: string): string {
  return `${prefix}:entitlements:${workspaceId}`;
}

export const ENTITLEMENT_CACHE_TTL_SECONDS = 60;
