import { AUDIT_ACTIONS } from '@tenderlens/shared';
import type { AuthClient } from '@tenderlens/db';
import type { Logger } from 'pino';
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { ApiError } from '../errors/api-error';
import type { AuditService } from './audit.service';
import type { LoginLockoutService } from './login-lockout.service';

const SECOND_FACTOR_PATHS = new Set([
  '/two-factor/verify-totp',
  '/two-factor/verify-backup-code',
  '/two-factor/verify-otp',
]);
const ACTOR_PATHS = new Set(['/change-password', '/revoke-sessions', '/two-factor/disable']);
const HTTP_UNAUTHORIZED = 401;

type HookContext = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

export interface AuthHookDeps {
  logger: Logger;
  authClient: AuthClient;
  lockout: LoginLockoutService;
  audit: AuditService;
}

function requestMeta(ctx: HookContext): RequestMeta {
  const headers = ctx.headers ?? ctx.request?.headers;
  const forwarded = headers?.get('x-forwarded-for')?.split(',')[0]?.trim();
  return { ip: forwarded || null, userAgent: headers?.get('user-agent') ?? null };
}

function emailFrom(body: unknown): string {
  const email = (body as { email?: unknown } | null | undefined)?.email;
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function lockedError(error: unknown): APIError {
  const retryAfter =
    error instanceof ApiError ? Number(error.details?.['retryAfterSeconds'] ?? 0) : 0;
  return new APIError(
    'TOO_MANY_REQUESTS',
    { message: 'Too many failed attempts. Try again later.', code: 'ACCOUNT_LOCKED' },
    retryAfter > 0 ? { 'Retry-After': String(retryAfter) } : undefined,
  );
}

export function createAuthHooks(deps: AuthHookDeps) {
  const { authClient, lockout, audit, logger } = deps;

  async function bestEffort(step: string, work: () => Promise<unknown>): Promise<void> {
    try {
      await work();
    } catch (err) {
      logger.error({ err, step }, 'auth hook side effect failed');
    }
  }
  const enablingTwoFactor = new WeakSet<object>();
  const actors = new WeakMap<object, string>();

  async function afterPasswordSignIn(ctx: HookContext): Promise<void> {
    const email = emailFrom(ctx.body);
    const meta = requestMeta(ctx);
    const returned = ctx.context.returned;
    if (isAPIError(returned)) {
      if (!email || returned.statusCode !== HTTP_UNAUTHORIZED) return;
      const locked = await lockout.recordFailure(email);
      const actor = await authClient.authUser.findUnique({
        where: { email },
        select: { id: true },
      });
      const base = { actorId: actor?.id ?? null, ...meta };
      await audit.record({
        action: AUDIT_ACTIONS.loginFailure,
        ...base,
        metadata: { reason: 'invalid_credentials' },
      });
      if (locked) await audit.record({ action: AUDIT_ACTIONS.loginLocked, ...base });
      return;
    }
    if (email) await bestEffort('reset lockout', () => lockout.reset(email));
    await bestEffort('drop prior session', () => dropPriorSession(ctx));
  }

  async function dropPriorSession(ctx: HookContext): Promise<void> {
    const created = ctx.context.newSession?.session.token;
    if (!created) return;
    const cookieName = ctx.context.authCookies.sessionToken.name;
    const prior = await ctx.getSignedCookie(cookieName, ctx.context.secret);
    if (prior && prior !== created) await ctx.context.internalAdapter.deleteSession(prior);
  }

  async function afterSecondFactor(ctx: HookContext): Promise<void> {
    const meta = requestMeta(ctx);
    const returned = ctx.context.returned;
    const existing = ctx.context.newSession ? null : await getSessionFromCtx(ctx);
    const actorId = ctx.context.newSession?.user.id ?? existing?.user.id ?? null;
    if (isAPIError(returned)) {
      await audit.record({ action: AUDIT_ACTIONS.twoFactorFailure, actorId, ...meta });
      return;
    }
    const verifiedAt = new Date();
    if (ctx.context.newSession) {
      await ctx.context.internalAdapter.updateSession(ctx.context.newSession.session.token, {
        twoFactorVerifiedAt: verifiedAt,
      });
      await dropPriorSession(ctx);
    } else if (existing) {
      const rotated = await ctx.context.internalAdapter.createSession(existing.user.id, false, {
        twoFactorVerifiedAt: verifiedAt,
      });
      await ctx.context.internalAdapter.deleteSession(existing.session.token);
      await setSessionCookie(ctx, { session: rotated, user: existing.user });
    }
    const enabling = enablingTwoFactor.has(ctx.context);
    await audit.record({
      action: enabling ? AUDIT_ACTIONS.twoFactorEnabled : AUDIT_ACTIONS.twoFactorVerified,
      actorId,
      ...meta,
    });
  }

  const before = createAuthMiddleware(async (ctx) => {
    if (ctx.path === '/sign-in/email') {
      const email = emailFrom(ctx.body);
      if (email) {
        await lockout.assertNotLocked(email).catch((error: unknown) => {
          if (error instanceof ApiError) throw lockedError(error);
          logger.error({ err: error }, 'login lockout check unavailable');
          throw new APIError('SERVICE_UNAVAILABLE', {
            message: 'Service temporarily unavailable.',
            code: 'SERVICE_UNAVAILABLE',
          });
        });
      }
      return;
    }
    if (ACTOR_PATHS.has(ctx.path)) {
      const session = await getSessionFromCtx(ctx).catch(() => null);
      if (session) actors.set(ctx.context, session.user.id);
    }
    if (ctx.path === '/change-password') {
      return { context: { body: { ...(ctx.body as object), revokeOtherSessions: true } } };
    }
    if (SECOND_FACTOR_PATHS.has(ctx.path)) {
      const session = await getSessionFromCtx(ctx).catch(() => null);
      if (session && !session.user.twoFactorEnabled) enablingTwoFactor.add(ctx.context);
      return { context: { body: { ...(ctx.body as object), trustDevice: false } } };
    }
  });

  const after = createAuthMiddleware(async (ctx) => {
    const meta = requestMeta(ctx);
    const failed = isAPIError(ctx.context.returned);
    if (ctx.path === '/sign-in/email') return afterPasswordSignIn(ctx);
    if (SECOND_FACTOR_PATHS.has(ctx.path)) return afterSecondFactor(ctx);
    if (failed) return;
    const actorId = actors.get(ctx.context) ?? null;
    if (ctx.path === '/two-factor/disable') {
      await audit.record({ action: AUDIT_ACTIONS.twoFactorDisabled, actorId, ...meta });
    }
    if (ctx.path === '/change-password') {
      await audit.record({ action: AUDIT_ACTIONS.passwordChanged, actorId, ...meta });
    }
    if (ctx.path === '/revoke-sessions') {
      await audit.record({ action: AUDIT_ACTIONS.signOutEverywhere, actorId, ...meta });
    }
  });

  return { before, after };
}
