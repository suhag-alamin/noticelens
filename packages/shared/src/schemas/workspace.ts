import { z } from 'zod';
import { memberRoleSchema } from '../enums';
import { workspaceStepSchema } from './onboarding';

export const PAGE_DEFAULT_LIMIT = 20;
export const PAGE_MAX_LIMIT = 100;

export const INVITABLE_ROLES = ['admin', 'member', 'viewer'] as const;

export const createWorkspaceSchema = workspaceStepSchema;

export const updateWorkspaceSchema = workspaceStepSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'Provide at least one field.' });

export const inviteCreateSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  role: z.enum(INVITABLE_ROLES).default('member'),
});

export const memberRolePatchSchema = z.object({
  role: memberRoleSchema,
});

export const pageQuerySchema = z.object({
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(PAGE_MAX_LIMIT).default(PAGE_DEFAULT_LIMIT),
});

export const uuidPageQuerySchema = pageQuerySchema.extend({
  cursor: z.uuid().optional(),
});

export const auditQuerySchema = uuidPageQuerySchema.extend({
  actor: z.string().min(1).max(100).optional(),
  action: z.string().min(1).max(100).optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;
export type InviteCreateInput = z.infer<typeof inviteCreateSchema>;
export type MemberRolePatchInput = z.infer<typeof memberRolePatchSchema>;
export type UuidPageQuery = z.infer<typeof uuidPageQuerySchema>;
export type PageQuery = z.infer<typeof pageQuerySchema>;
export type AuditQuery = z.infer<typeof auditQuerySchema>;
