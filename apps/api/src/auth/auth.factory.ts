import type { AuthClient, TenantClient } from '@tenderlens/db';
import { AUDIT_ACTIONS } from '@tenderlens/shared';
import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { twoFactor } from 'better-auth/plugins/two-factor';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import type { AuditService } from './audit.service';
import { createAuthHooks } from './auth-hooks';
import {
  BACKUP_CODE_COUNT,
  RESET_TOKEN_SECONDS,
  SESSION_IDLE_SECONDS,
  SESSION_REFRESH_SECONDS,
  VERIFICATION_TOKEN_SECONDS,
} from './auth.types';
import { isBreachedPassword } from './breached-passwords';
import type { EmailQueueProducer } from './email-queue.producer';
import type { LoginLockoutService } from './login-lockout.service';
import { hashPassword, verifyPassword } from './password';
import { bootstrapAccount } from './signup-bootstrap';

const MIN_PASSWORD_LENGTH = 10;
const MAX_PASSWORD_LENGTH = 128;
const TWO_FACTOR_CHALLENGE_SECONDS = 10 * 60;
const COOKIE_PREFIX = 'tl';

export interface AuthDeps {
  env: Env;
  authClient: AuthClient;
  tenant: TenantClient;
  lockout: LoginLockoutService;
  emailQueue: EmailQueueProducer;
  audit: AuditService;
  logger: Logger;
}

export function createAuth(deps: AuthDeps) {
  const { env, authClient, tenant, lockout, emailQueue, audit, logger } = deps;
  const secureCookies = env.APP_URL.startsWith('https://');
  const hooks = createAuthHooks({ authClient, lockout, audit, logger });

  return betterAuth({
    appName: 'TenderLens',
    baseURL: env.APP_URL,
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.APP_URL],
    telemetry: { enabled: false },
    rateLimit: { enabled: false },
    database: prismaAdapter(authClient, { provider: 'postgresql' }),
    user: { modelName: 'authUser' },
    account: {
      modelName: 'authAccount',
      accountLinking: { enabled: true, trustedProviders: ['google'] },
    },
    verification: { modelName: 'authVerification', storeIdentifier: 'hashed' },
    session: {
      modelName: 'authSession',
      expiresIn: SESSION_IDLE_SECONDS,
      updateAge: SESSION_REFRESH_SECONDS,
      cookieCache: { enabled: false },
      additionalFields: {
        twoFactorVerifiedAt: { type: 'date', required: false, input: false },
      },
    },
    advanced: {
      cookiePrefix: COOKIE_PREFIX,
      useSecureCookies: secureCookies,
      ipAddress: { ipAddressHeaders: ['x-forwarded-for'] },
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
        secure: secureCookies,
        path: '/',
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      resetPasswordTokenExpiresIn: RESET_TOKEN_SECONDS,
      revokeSessionsOnPasswordReset: true,
      password: {
        hash: async (password) => {
          if (isBreachedPassword(password)) {
            throw new APIError('BAD_REQUEST', {
              message: 'This password appears in known data breaches. Choose a different one.',
              code: 'PASSWORD_BREACHED',
            });
          }
          return hashPassword(password);
        },
        verify: verifyPassword,
      },
      sendResetPassword: async ({ user, url, token }) => {
        emailQueue.enqueue(user.id, {
          template: 'reset-password',
          to: user.email,
          props: { name: user.name, url },
          keyPrefix: 'reset',
          keySeed: token,
        });
      },
      onPasswordReset: async ({ user }) => {
        await audit.record({ action: AUDIT_ACTIONS.passwordChanged, actorId: user.id });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: false,
      expiresIn: VERIFICATION_TOKEN_SECONDS,
      sendVerificationEmail: async ({ user, url, token }) => {
        emailQueue.enqueue(user.id, {
          template: 'verify-email',
          to: user.email,
          props: { name: user.name, url },
          keyPrefix: 'verify',
          keySeed: token,
        });
      },
    },
    socialProviders:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
        : {},
    plugins: [
      twoFactor({
        issuer: 'TenderLens',
        twoFactorCookieMaxAge: TWO_FACTOR_CHALLENGE_SECONDS,
        backupCodeOptions: { amount: BACKUP_CODE_COUNT },
        schema: { twoFactor: { modelName: 'authTwoFactor' } },
      }),
    ],
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            try {
              await bootstrapAccount(tenant, { id: user.id, email: user.email, name: user.name });
            } catch (err) {
              logger.error(
                { err, userId: user.id },
                'account bootstrap failed, removing auth user',
              );
              await authClient.authUser.deleteMany({ where: { id: user.id } });
              throw new APIError('INTERNAL_SERVER_ERROR', {
                message: 'Could not create the account.',
              });
            }
          },
        },
      },
      session: {
        create: {
          after: async (session) => {
            await audit.record({
              action: AUDIT_ACTIONS.loginSuccess,
              actorId: session.userId,
              ip: session.ipAddress,
              userAgent: session.userAgent,
            });
          },
        },
      },
    },
    hooks,
  });
}

export type Auth = ReturnType<typeof createAuth>;
