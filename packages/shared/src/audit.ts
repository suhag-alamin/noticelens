export const AUDIT_ACTIONS = {
  loginSuccess: 'auth.login.success',
  loginFailure: 'auth.login.failure',
  loginLocked: 'auth.login.locked',
  twoFactorEnabled: 'auth.2fa.enabled',
  twoFactorDisabled: 'auth.2fa.disabled',
  twoFactorVerified: 'auth.2fa.verified',
  twoFactorFailure: 'auth.2fa.failure',
  passwordChanged: 'auth.password.changed',
  passwordResetRequested: 'auth.password.reset_requested',
  signOutEverywhere: 'auth.signout_all',
  workspaceCreated: 'workspace.created',
  workspaceUpdated: 'workspace.updated',
  workspaceDeleted: 'workspace.deleted',
  memberRoleChanged: 'member.role_changed',
  memberRemoved: 'member.removed',
  memberLeft: 'member.left',
  inviteCreated: 'invite.created',
  inviteRevoked: 'invite.revoked',
  inviteAccepted: 'invite.accepted',
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];
