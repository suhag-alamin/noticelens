import { z } from 'zod';
import { jobPayloadSchema } from '../queues';

export const PAID_PLAN_CODES = ['pro', 'team'] as const;

export const checkoutSchema = z.object({
  planCode: z.enum(PAID_PLAN_CODES),
});

export const billingEventJobSchema = jobPayloadSchema.extend({
  eventId: z.string().min(1).max(255),
});

export type BillingEventJob = z.infer<typeof billingEventJobSchema>;

export type PaidPlanCode = (typeof PAID_PLAN_CODES)[number];
export type CheckoutInput = z.infer<typeof checkoutSchema>;
