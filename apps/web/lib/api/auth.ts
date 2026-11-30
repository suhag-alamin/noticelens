import { apiClient } from './client';

const APP_HOME = '/app';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  isPlatformAdmin: boolean;
}

export interface SignInResult {
  twoFactorRedirect?: boolean;
}

export interface TwoFactorSetup {
  totpURI: string;
  backupCodes: string[];
}

export interface SessionSummary {
  id: string;
  token: string;
  createdAt: string;
  expiresAt: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const post = <T>(path: string, body?: unknown) => apiClient.post<T>(path, body);

export const authApi = {
  signUp: (input: { name: string; email: string; password: string }) =>
    post('/api/auth/sign-up/email', { ...input, callbackURL: '/login?verified=1' }),
  signIn: (input: { email: string; password: string }) =>
    post<SignInResult>('/api/auth/sign-in/email', input),
  signInWithGoogle: async (callbackURL: string = APP_HOME): Promise<string | null> => {
    const result = await post<{ url?: string }>('/api/auth/sign-in/social', {
      provider: 'google',
      callbackURL,
      newUserCallbackURL: '/onboarding',
    });
    return result?.url ?? null;
  },
  resendVerification: (email: string) =>
    post('/api/auth/send-verification-email', { email, callbackURL: '/login?verified=1' }),
  requestPasswordReset: (email: string) =>
    post('/api/auth/request-password-reset', { email, redirectTo: '/reset-password' }),
  resetPassword: (input: { newPassword: string; token: string }) =>
    post('/api/auth/reset-password', input),
  changePassword: (input: { currentPassword: string; newPassword: string }) =>
    post('/api/auth/change-password', input),
  verifyTotp: (code: string) => post('/api/auth/two-factor/verify-totp', { code }),
  verifyBackupCode: (code: string) => post('/api/auth/two-factor/verify-backup-code', { code }),
  enableTwoFactor: (password: string) =>
    post<TwoFactorSetup>('/api/auth/two-factor/enable', { password }),
  disableTwoFactor: (password: string) => post('/api/auth/two-factor/disable', { password }),
  signOut: () => post('/api/auth/sign-out'),
  signOutEverywhere: () => post('/api/auth/revoke-sessions'),
  listSessions: async (): Promise<SessionSummary[]> =>
    (await apiClient.get<SessionSummary[]>('/api/auth/list-sessions')) ?? [],
  revokeSession: (token: string) => post('/api/auth/revoke-session', { token }),
  currentUser: () => apiClient.get<{ user: SessionUser }>('/api/v1/me'),
  currentSessionToken: async (): Promise<string | null> =>
    (await apiClient.get<{ session?: { token?: string } } | null>('/api/auth/get-session'))?.session
      ?.token ?? null,
};
