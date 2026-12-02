import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { AuthClient } from '@noticelens/db';
import type { FastifyReply } from 'fastify';
import type pg from 'pg';
import { ApiError } from '../errors/api-error';
import { AUTH, AUTH_CLIENT, PG_POOL } from '../tokens';
import { toWebHeaders } from './auth-http';
import { type AuthenticatedRequest, SESSION_ABSOLUTE_MS } from './auth.types';
import type { Auth } from './auth.factory';

interface AppUserRow {
  is_platform_admin: boolean;
  disabled_at: Date | null;
  deleted_at: Date | null;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(AUTH_CLIENT) private readonly authClient: AuthClient,
    @Inject(PG_POOL) private readonly pool: pg.Pool,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest>();
    const reply = http.getResponse<FastifyReply>();

    const result = await this.auth.api.getSession({
      headers: toWebHeaders(request),
      returnHeaders: true,
    });
    const found = result.response;
    if (!found) throw new ApiError('UNAUTHENTICATED', 'Sign in to continue.');

    const age = Date.now() - new Date(found.session.createdAt).getTime();
    if (age > SESSION_ABSOLUTE_MS) {
      await this.authClient.authSession.deleteMany({ where: { id: found.session.id } });
      throw new ApiError('UNAUTHENTICATED', 'Your session has expired. Sign in again.');
    }
    if (!found.user.emailVerified) {
      throw new ApiError('EMAIL_NOT_VERIFIED', 'Verify your email address to continue.');
    }

    if (found.user.twoFactorEnabled && !found.session.twoFactorVerifiedAt) {
      throw new ApiError('TWO_FACTOR_REQUIRED', 'Verify a two-factor code to continue.');
    }

    const row = await this.loadAppUser(found.user.id);
    if (!row || row.disabled_at || row.deleted_at) {
      throw new ApiError('UNAUTHENTICATED', 'Sign in to continue.');
    }

    const refreshed = result.headers.getSetCookie();
    if (refreshed.length > 0) reply.header('set-cookie', refreshed);

    request.auth = {
      sessionId: found.session.id,
      twoFactorVerifiedAt: found.session.twoFactorVerifiedAt
        ? new Date(found.session.twoFactorVerifiedAt)
        : null,
      user: {
        id: found.user.id,
        email: found.user.email,
        name: found.user.name,
        image: found.user.image ?? null,
        emailVerified: found.user.emailVerified,
        twoFactorEnabled: Boolean(found.user.twoFactorEnabled),
        isPlatformAdmin: row.is_platform_admin,
      },
    };
    return true;
  }

  private async loadAppUser(id: string): Promise<AppUserRow | undefined> {
    const { rows } = await this.pool.query<AppUserRow>(
      'select is_platform_admin, disabled_at, deleted_at from users where id = $1',
      [id],
    );
    return rows[0];
  }
}
