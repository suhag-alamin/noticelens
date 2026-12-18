import { z } from 'zod';
import { pipelineStageSchema } from '../enums';

export const COMMENT_MAX_CHARS = 5_000;
export const NOTIFICATION_KINDS = ['match_high', 'deadline', 'assigned', 'mention'] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export const pipelineMoveSchema = z
  .strictObject({
    version: z.number().int().positive(),
    stage: pipelineStageSchema.optional(),
    beforeId: z.uuid().nullable().optional(),
    afterId: z.uuid().nullable().optional(),
    assigneeId: z.string().min(1).nullable().optional(),
  })
  .refine(
    (value) =>
      value.stage !== undefined ||
      value.beforeId !== undefined ||
      value.afterId !== undefined ||
      value.assigneeId !== undefined,
    { message: 'Nothing to change.' },
  );
export type PipelineMoveInput = z.infer<typeof pipelineMoveSchema>;

export const commentCreateSchema = z.object({
  body: z.string().trim().min(1).max(COMMENT_MAX_CHARS),
});
export type CommentCreateInput = z.infer<typeof commentCreateSchema>;

export const notificationsReadSchema = z.object({
  ids: z.array(z.uuid()).max(200).optional(),
});
export type NotificationsReadInput = z.infer<typeof notificationsReadSchema>;

export const notificationsQuerySchema = z.object({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type NotificationsQuery = z.infer<typeof notificationsQuerySchema>;

export const pipelineBoardQuerySchema = z.object({ assigneeId: z.string().min(1).optional() });

export const PIPELINE_CHANGE_KINDS = ['created', 'stage_changed', 'moved', 'assigned', 'note'] as const;

export const pipelineChangeEventSchema = z.object({
  type: z.literal('pipeline'),
  workspaceId: z.uuid(),
  itemId: z.uuid(),
  version: z.number().int(),
  actorId: z.string(),
  kind: z.enum(PIPELINE_CHANGE_KINDS),
});
export type PipelineChangeEventDto = z.infer<typeof pipelineChangeEventSchema>;

export const notificationEventSchema = z.object({
  type: z.literal('notification'),
  workspaceId: z.uuid(),
  userId: z.string(),
  notificationId: z.uuid(),
  kind: z.enum(NOTIFICATION_KINDS),
});
export type NotificationEventDto = z.infer<typeof notificationEventSchema>;
