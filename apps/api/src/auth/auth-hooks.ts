import type { AuthClient } from '@noticelens/db';
import { AUDIT_ACTIONS } from '@noticelens/shared';
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import type { Logger } from 'pino';
import { ApiError } from '../errors/api-error';
import type { AuditService } from './audit.service';
import { SESSION_ABSOLUTE_MS } from './auth.types';
import { isBreachedPassword } from './breached-passwords';
import type { LoginLockoutService } from './login-lockout.service';

const SECOND_FACTOR_PATHS = new Set([
  '/two-factor/verify-totp',
  '/two-factor/verify-backup-code',
  '/two-factor/verify-otp',
]);
const ACTOR_PATHS = new Set(['/change-password', '/revoke-sessions', '/two-factor/disable']);
const NEW_PASSWORD_FIELDS: Record<string, string> = {
  '/sign-up/email': 'password',
  '/reset-password': 'newPassword',
  '/change-password': 'newPassword',
  '/set-password': 'newPassword',
};
const PROFILE_PATHS = new Set(['/sign-up/email', '/update-user']);
const SESSIONLESS_PREFIXES = [
  '/sign-in/',
  '/sign-up/',
  '/callback/',
  '/request-password-reset',
  '/reset-password',
  '/verify-email',
  '/send-verification-email',
  '/two-factor/verify',
];
const HTTP_UNAUTHORIZED = 401;
const MAX_NAME_LENGTH = 100;
const MAX_IMAGE_LENGTH = 2048;

type HookContext = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

export interface AuthHookDeps {
  logger: Logger;
  authClient: AuthClient;
  lockout: LoginLockoutService;
  twoFactorLockout: LoginLockoutService;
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

function bodyField(body: unknown, field: string): unknown {
  return (body as Record<string, unknown> | null | undefined)?.[field];
}

function badRequest(message: string, code: string): APIError {
  return new APIError('BAD_REQUEST', { message, code });
}

function lockedError(error: ApiError): APIError {
  const retryAfter = Number(error.details?.['retryAfterSeconds'] ?? 0);
  return new APIError(
    'TOO_MANY_REQUESTS',
    { message: 'Too many failed attempts. Try again later.', code: 'ACCOUNT_LOCKED' },
    retryAfter > 0 ? { 'Retry-After': String(retryAfter) } : undefined,
  );
}

function assertProfileFields(body: unknown): void {
  const name = bodyField(body, 'name');
  if (typeof name === 'string' && name.length > MAX_NAME_LENGTH) {
    throw badRequest(`Name must be at most ${MAX_NAME_LENGTH} characters.`, 'NAME_TOO_LONG');
  }
  const image = bodyField(body, 'image');
  if (image === undefined || image === null) return;
  if (
    typeof image !== 'string' ||
    image.length > MAX_IMAGE_LENGTH ||
    !image.startsWith('https://')
  ) {
    throw badRequest('Image must be an https URL.', 'INVALID_IMAGE');
  }
}

function assertPasswordAllowed(path: string, body: unknown): void {
  const field = NEW_PASSWORD_FIELDS[path];
  const password = field ? bodyField(body, field) : undefined;
  if (typeof password === 'string' && isBreachedPassword(password)) {
    throw badRequest(
      'This password appears in known data breaches. Choose a different one.',
      'PASSWORD_BREACHED',
    );
  }
}

export function createAuthHooks(deps: AuthHookDeps) {
  const { authClient, lockout, twoFactorLockout, audit, logger } = deps;
  const passwordAttempts = new WeakMap<object, number>();
  const stepUpUsers = new WeakMap<object, string>();
  const enablingTwoFactor = new WeakSet<object>();
  const actors = new WeakMap<object, string>();

  async function bestEffort(step: string, work: () => Promise<unknown>): Promise<void> {
    try {
      await work();
    } catch (err) {
      logger.error({ err, step }, 'auth hook side effect failed');
    }
  }

  async function guard(counter: LoginLockoutService, identifier: string): Promise<number> {
    try {
      return await counter.beginAttempt(identifier);
    } catch (error) {
      if (error instanceof ApiError) throw lockedError(error);
      logger.error({ err: error }, 'attempt counter unavailable');
      throw new APIError('SERVICE_UNAVAILABLE', {
        message: 'Service temporarily unavailable.',
        code: 'SERVICE_UNAVAILABLE',
      });
    }
  }

  async function enforceSessionAge(ctx: HookContext) {
    const found = await getSessionFromCtx(ctx).catch(() => null);
    if (!found) return null;
    if (Date.now() - new Date(found.session.createdAt).getTime() <= SESSION_ABSOLUTE_MS)
      return found;
    await ctx.context.internalAdapter.deleteSession(found.session.token);
    if (SESSIONLESS_PREFIXES.some((prefix) => ctx.path.startsWith(prefix))) return null;
    throw new APIError('UNAUTHORIZED', {
      message: 'Your session has expired. Sign in again.',
      code: 'SESSION_EXPIRED',
    });
  }

  async function beforeSecondFactor(ctx: HookContext, userId: string | undefined) {
    if (userId) {
      await guard(twoFactorLockout, userId);
      stepUpUsers.set(ctx.context, userId);
    }
    return { context: { body: { ...(ctx.body as object), trustDevice: false } } };
  }

  const before = createAuthMiddleware(async (ctx) => {
    const session = await enforceSessionAge(ctx);
    assertPasswordAllowed(ctx.path, ctx.body);
    if (PROFILE_PATHS.has(ctx.path)) assertProfileFields(ctx.body);

    if (ctx.path === '/sign-in/email') {
      const email = emailFrom(ctx.body);
      if (email) passwordAttempts.set(ctx.context, await guard(lockout, email));
      return;
    }
    if (session && ACTOR_PATHS.has(ctx.path)) actors.set(ctx.context, session.user.id);
    if (ctx.path === '/change-password') {
      return { context: { body: { ...(ctx.body as object), revokeOtherSessions: true } } };
    }
    if (SECOND_FACTOR_PATHS.has(ctx.path)) {
      if (session && !session.user.twoFactorEnabled) enablingTwoFactor.add(ctx.context);
      return beforeSecondFactor(ctx, session?.user.id);
    }
  });

  async function dropPriorSession(ctx: HookContext): Promise<void> {
    const created = ctx.context.newSession?.session.token;
    if (!created) return;
    const prior = await ctx.getSignedCookie(
      ctx.context.authCookies.sessionToken.name,
      ctx.context.secret,
    );
    if (prior && prior !== created) await ctx.context.internalAdapter.deleteSession(prior);
  }

  async function afterPasswordSignIn(ctx: HookContext): Promise<void> {
    const email = emailFrom(ctx.body);
    const returned = ctx.context.returned;
    if (!isAPIError(returned)) {
      if (email) await bestEffort('reset lockout', () => lockout.reset(email));
      await bestEffort('drop prior session', () => dropPriorSession(ctx));
      return;
    }
    if (!email || returned.statusCode !== HTTP_UNAUTHORIZED) return;
    await bestEffort('record login failure', async () => {
      const actor = await authClient.authUser.findUnique({
        where: { email },
        select: { id: true },
      });
      const base = { actorId: actor?.id ?? null, ...requestMeta(ctx) };
      await audit.record({
        action: AUDIT_ACTIONS.loginFailure,
        ...base,
        metadata: { reason: 'invalid_credentials' },
      });
      if (passwordAttempts.get(ctx.context) === lockout.maxFailures) {
        await audit.record({ action: AUDIT_ACTIONS.loginLocked, ...base });
      }
    });
  }

  async function markSecondFactorVerified(ctx: HookContext, verifiedAt: Date): Promise<void> {
    const adapter = ctx.context.internalAdapter;
    if (ctx.context.newSession) {
      await adapter.updateSession(ctx.context.newSession.session.token, {
        twoFactorVerifiedAt: verifiedAt,
      });
      await dropPriorSession(ctx);
      return;
    }
    const existing = await getSessionFromCtx(ctx);
    if (!existing) return;
    const rotated = await adapter.createSession(
      existing.user.id,
      false,
      { twoFactorVerifiedAt: verifiedAt, createdAt: existing.session.createdAt },
      true,
    );
    await adapter.deleteSession(existing.session.token);
    await setSessionCookie(ctx, { session: rotated, user: existing.user });
  }

  async function afterSecondFactor(ctx: HookContext): Promise<void> {
    const meta = requestMeta(ctx);
    const stepUpUser = stepUpUsers.get(ctx.context);
    const actorId = ctx.context.newSession?.user.id ?? stepUpUser ?? null;
    if (isAPIError(ctx.context.returned)) {
      await bestEffort('audit second factor failure', () =>
        audit.record({ action: AUDIT_ACTIONS.twoFactorFailure, actorId, ...meta }),
      );
      return;
    }
    if (stepUpUser)
      await bestEffort('reset step up counter', () => twoFactorLockout.reset(stepUpUser));
    await markSecondFactorVerified(ctx, new Date());
    await audit.record({
      action: enablingTwoFactor.has(ctx.context)
        ? AUDIT_ACTIONS.twoFactorEnabled
        : AUDIT_ACTIONS.twoFactorVerified,
      actorId,
      ...meta,
    });
  }

  const after = createAuthMiddleware(async (ctx) => {
    if (ctx.path === '/sign-in/email') return afterPasswordSignIn(ctx);
    if (SECOND_FACTOR_PATHS.has(ctx.path)) return afterSecondFactor(ctx);
    if (isAPIError(ctx.context.returned)) return;
    const actorId = actors.get(ctx.context) ?? null;
    const meta = requestMeta(ctx);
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
