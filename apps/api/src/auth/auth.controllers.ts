import { Controller, Get, Inject, Req, Res, UseGuards } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import type pg from 'pg';
import type { Env } from '../config/env';
import { ENV, PG_POOL } from '../tokens';
import { AuthGuard } from './auth.guard';
import type { AuthenticatedRequest, CurrentUserData } from './auth.types';
import { parseCookies } from './cookies';
import { CurrentUser } from './current-user.decorator';
import { CSRF_COOKIE, issueCsrfToken, verifyCsrf } from './csrf';
import { PlatformAdminGuard } from './platform-admin.guard';

const CSRF_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

interface MembershipRow {
  workspace_id: string;
  role: string;
  name: string;
  slug: string;
}

@Controller('csrf')
export class CsrfController {
  constructor(@Inject(ENV) private readonly env: Env) {}

  @Get()
  issue(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): { csrfToken: string } {
    const secret = this.env.BETTER_AUTH_SECRET;
    const existing = parseCookies(request.headers.cookie)[CSRF_COOKIE];
    if (existing && verifyCsrf({ cookie: existing, header: existing, secret })) {
      return { csrfToken: existing };
    }
    const token = issueCsrfToken(secret);
    const secure = this.env.APP_URL.startsWith('https://') ? '; Secure' : '';
    reply.header(
      'set-cookie',
      `${CSRF_COOKIE}=${token}; Path=/; SameSite=Lax; Max-Age=${CSRF_MAX_AGE_SECONDS}${secure}`,
    );
    return { csrfToken: token };
  }
}

@Controller('me')
@UseGuards(AuthGuard)
export class MeController {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  @Get()
  async me(@CurrentUser() user: CurrentUserData) {
    const memberships = await this.loadMemberships(user.id);
    return {
      user,
      memberships: memberships.map((row) => ({
        workspaceId: row.workspace_id,
        role: row.role,
        workspace: { name: row.name, slug: row.slug },
      })),
    };
  }

  private async loadMemberships(userId: string): Promise<MembershipRow[]> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query("select set_config('app.user_id', $1, true)", [userId]);
      const { rows } = await client.query<MembershipRow>(
        `select m.workspace_id, m.role, w.name, w.slug
         from memberships m join workspaces w on w.id = m.workspace_id
         where m.user_id = $1 and w.deleted_at is null order by m.created_at`,
        [userId],
      );
      await client.query('commit');
      return rows;
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }
}

@Controller('admin')
@UseGuards(AuthGuard, PlatformAdminGuard)
export class AdminController {
  @Get('me')
  me(@CurrentUser() user: CurrentUserData): { user: CurrentUserData } {
    return { user };
  }
}
