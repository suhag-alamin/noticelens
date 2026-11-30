import { z } from 'zod';
import { jobKeySchema } from './queues';

const base = { jobKey: jobKeySchema, to: z.string().email().max(254) };
const link = z.string().url().max(2048);

export const emailJobSchema = z.discriminatedUnion('template', [
  z.object({
    ...base,
    template: z.literal('verify-email'),
    props: z.object({ name: z.string().max(200), url: link }),
  }),
  z.object({
    ...base,
    template: z.literal('reset-password'),
    props: z.object({ name: z.string().max(200), url: link }),
  }),
  z.object({
    ...base,
    template: z.literal('new-device-sign-in'),
    props: z.object({
      name: z.string().max(200),
      device: z.string().max(300),
      ip: z.string().max(64).optional(),
      time: z.string().max(64),
    }),
  }),
  z.object({
    ...base,
    template: z.literal('invite'),
    props: z.object({
      inviterName: z.string().max(200),
      workspaceName: z.string().max(200),
      url: link,
    }),
  }),
]);

export type EmailJob = z.infer<typeof emailJobSchema>;
export type EmailTemplate = EmailJob['template'];
