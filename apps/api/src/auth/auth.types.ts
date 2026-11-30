import type { FastifyRequest } from 'fastify';

export interface CurrentUserData {
  id: string;
  email: string;
  name: string;
  image: string | null;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  isPlatformAdmin: boolean;
}

export interface AuthContextData {
  user: CurrentUserData;
  sessionId: string;
  twoFactorVerifiedAt: Date | null;
}

export type AuthenticatedRequest = FastifyRequest & { auth?: AuthContextData };

export const SESSION_IDLE_SECONDS = 7 * 24 * 60 * 60;
export const SESSION_REFRESH_SECONDS = 24 * 60 * 60;
export const SESSION_ABSOLUTE_MS = 30 * 24 * 60 * 60 * 1000;
export const RESET_TOKEN_SECONDS = 30 * 60;
export const VERIFICATION_TOKEN_SECONDS = 24 * 60 * 60;
export const BACKUP_CODE_COUNT = 10;
