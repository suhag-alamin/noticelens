import { Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import {
  type AuthClient,
  type TenantClient,
  createAuthClient,
  createTenantClient,
} from '@noticelens/db';
import type { FastifyInstance } from 'fastify';
import type { Redis } from 'ioredis';
import type pg from 'pg';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import {
  AUDIT_SERVICE,
  AUTH,
  AUTH_CLIENT,
  EMAIL_QUEUE,
  ENV,
  IP_RATE_LIMITER,
  LOGGER,
  LOGIN_LOCKOUT,
  TWO_FACTOR_LOCKOUT,
  PG_POOL,
  REDIS,
  TENANT_CLIENT,
} from '../tokens';
import { AuditService } from './audit.service';
import { registerAuthSecurity } from './auth-security.hook';
import { AdminController, CsrfController, MeController } from './auth.controllers';
import { type Auth, createAuth } from './auth.factory';
import { AuthGuard } from './auth.guard';
import { registerAuthRoutes } from './auth.routes';
import { EmailQueueProducer } from './email-queue.producer';
import { IpRateLimiter } from './ip-rate-limiter';
import { LoginLockoutService } from './login-lockout.service';
import { PlatformAdminGuard } from './platform-admin.guard';

export class AuthHttp {
  constructor(
    private readonly env: Env,
    private readonly auth: Auth,
    private readonly rateLimiter: IpRateLimiter,
    private readonly logger: Logger,
  ) {}

  register(fastify: FastifyInstance): void {
    registerAuthSecurity(fastify, {
      appOrigin: new URL(this.env.APP_URL).origin,
      ipLimit: this.env.AUTH_IP_RATE_LIMIT,
      rateLimiter: this.rateLimiter,
      csrfSecret: this.env.BETTER_AUTH_SECRET,
      onError: (err) => this.logger.error({ err }, 'auth rate limiter unavailable'),
    });
    registerAuthRoutes(fastify, this.auth, this.env.APP_URL);
  }
}

const TWO_FACTOR_MAX_ATTEMPTS = 10;

const redisPrefix = (env: Env): string => `${env.QUEUE_PREFIX}:auth`;

@Module({
  controllers: [CsrfController, MeController, AdminController],
  providers: [
    {
      provide: AUTH_CLIENT,
      inject: [ENV],
      useFactory: (env: Env): AuthClient => createAuthClient(env.DATABASE_URL),
    },
    {
      provide: TENANT_CLIENT,
      inject: [ENV],
      useFactory: (env: Env): TenantClient => createTenantClient(env.DATABASE_URL),
    },
    {
      provide: LOGIN_LOCKOUT,
      inject: [REDIS, ENV],
      useFactory: (redis: Redis, env: Env) =>
        new LoginLockoutService(redis, { prefix: redisPrefix(env) }),
    },
    {
      provide: TWO_FACTOR_LOCKOUT,
      inject: [REDIS, ENV],
      useFactory: (redis: Redis, env: Env) =>
        new LoginLockoutService(redis, {
          prefix: `${redisPrefix(env)}:2fa`,
          maxFailures: TWO_FACTOR_MAX_ATTEMPTS,
        }),
    },
    {
      provide: IP_RATE_LIMITER,
      inject: [REDIS, ENV],
      useFactory: (redis: Redis, env: Env) =>
        new IpRateLimiter(redis, { prefix: redisPrefix(env) }),
    },
    {
      provide: AUDIT_SERVICE,
      inject: [PG_POOL, LOGGER],
      useFactory: (pool: pg.Pool, logger: Logger) => new AuditService(pool, logger),
    },
    {
      provide: EMAIL_QUEUE,
      inject: [ENV, LOGGER],
      useFactory: (env: Env, logger: Logger) =>
        new EmailQueueProducer(env.REDIS_URL, env.QUEUE_PREFIX, logger),
    },
    {
      provide: AUTH,
      inject: [
        ENV,
        AUTH_CLIENT,
        TENANT_CLIENT,
        LOGIN_LOCKOUT,
        TWO_FACTOR_LOCKOUT,
        EMAIL_QUEUE,
        AUDIT_SERVICE,
        LOGGER,
      ],
      useFactory: (
        env: Env,
        authClient: AuthClient,
        tenant: TenantClient,
        lockout: LoginLockoutService,
        twoFactorLockout: LoginLockoutService,
        emailQueue: EmailQueueProducer,
        audit: AuditService,
        logger: Logger,
      ) =>
        createAuth({
          env,
          authClient,
          tenant,
          lockout,
          twoFactorLockout,
          emailQueue,
          audit,
          logger,
        }),
    },
    {
      provide: AuthHttp,
      inject: [ENV, AUTH, IP_RATE_LIMITER, LOGGER],
      useFactory: (env: Env, auth: Auth, limiter: IpRateLimiter, logger: Logger) =>
        new AuthHttp(env, auth, limiter, logger),
    },
    AuthGuard,
    PlatformAdminGuard,
  ],
  exports: [
    AUTH,
    AUTH_CLIENT,
    TENANT_CLIENT,
    AUDIT_SERVICE,
    EMAIL_QUEUE,
    IP_RATE_LIMITER,
    AuthHttp,
    AuthGuard,
    PlatformAdminGuard,
  ],
})
export class AuthModule implements OnApplicationShutdown {
  constructor(
    @Inject(AUTH_CLIENT) private readonly authClient: AuthClient,
    @Inject(TENANT_CLIENT) private readonly tenant: TenantClient,
    @Inject(EMAIL_QUEUE) private readonly emailQueue: EmailQueueProducer,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await Promise.allSettled([
      this.authClient.$disconnect(),
      this.tenant.close(),
      this.emailQueue.close(),
    ]);
  }
}
