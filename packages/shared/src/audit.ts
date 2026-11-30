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
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];
