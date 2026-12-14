import type { ModuleMetadata } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createIsolatedDatabase, getTestInfra, uniqueRedisPrefix } from '@noticelens/db/test';
import type { EmailJob } from '@noticelens/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import pg from 'pg';
import { generateSync } from 'otplib';
import { AppModule } from '../../src/app.module';
import { configureApp, createAdapter } from '../../src/app';
import { type Env, loadEnv } from '../../src/config/env';
import { createLogger } from '../../src/logger/logger';

const TEST_LOG_LEVEL = process.env['TEST_LOG_LEVEL'] ?? 'silent';
export const APP_ORIGIN = 'http://localhost:3000';
export const STRONG_PASSWORD = 'correct horse battery staple 42';
const POLL_INTERVAL_MS = 40;
const POLL_TIMEOUT_MS = 6_000;

export interface TestResponse {
  status: number;
  body: unknown;
  headers: Record<string, string | string[] | number | undefined>;
  setCookies: string[];
}

function parseBody(raw: string): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export class TestClient {
  private readonly cookies = new Map<string, string>();

  constructor(
    private readonly app: NestFastifyApplication,
    readonly ip: string,
  ) {}

  cookie(name: string): string | undefined {
    return this.cookies.get(name);
  }

  cookieHeader(): string {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  clearCookies(): void {
    this.cookies.clear();
  }

  setCookie(name: string, value: string): void {
    this.cookies.set(name, value);
  }

  async csrfToken(): Promise<string> {
    const existing = this.cookies.get('tl_csrf');
    if (existing) return existing;
    await this.send('GET', '/api/v1/csrf');
    return this.cookies.get('tl_csrf') ?? '';
  }

  async send(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    options: {
      body?: unknown;
      rawBody?: string | Buffer;
      csrf?: boolean;
      headers?: Record<string, string>;
    } = {},
  ): Promise<TestResponse> {
    const headers: Record<string, string> = { origin: APP_ORIGIN, ...options.headers };
    if (method !== 'GET' && options.csrf !== false) {
      headers['x-csrf-token'] = await this.csrfToken();
    }
    const cookie = this.cookieHeader();
    if (cookie) headers['cookie'] = cookie;
    const response = await this.app.inject({
      method,
      url,
      headers,
      remoteAddress: this.ip,
      ...(options.rawBody === undefined
        ? options.body === undefined
          ? {}
          : { payload: options.body as object }
        : { payload: options.rawBody }),
    });
    const setCookies = ([] as string[]).concat(
      (response.headers['set-cookie'] as string[] | undefined) ?? [],
    );
    for (const raw of setCookies) this.absorb(raw);
    return {
      status: response.statusCode,
      body: parseBody(response.body),
      headers: response.headers,
      setCookies,
    };
  }

  private absorb(raw: string): void {
    const [pair = '', ...attributes] = raw.split(';');
    const index = pair.indexOf('=');
    const name = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    const maxAge = attributes.find((a) => a.trim().toLowerCase().startsWith('max-age='));
    const expired = maxAge !== undefined && Number(maxAge.split('=')[1]) <= 0;
    if (!value || expired) this.cookies.delete(name);
    else this.cookies.set(name, value);
  }
}

export interface AuthHarness {
  app: NestFastifyApplication;
  env: Env;
  admin: pg.Client;
  databaseUrl: string;
  client(ip?: string): TestClient;
  emails(): Promise<EmailJob[]>;
  waitForEmail(template: EmailJob['template'], to: string, after?: number): Promise<EmailJob>;
  close(): Promise<void>;
}

const TEST_PLANS = [
  {
    code: 'free',
    name: 'Free',
    priceCents: 0,
    limits: {
      profiles: 1,
      seats: 1,
      alerts: 3,
      askPerDay: 10,
      bidAssistPerMonth: 3,
      pipeline: false,
      insights: 'basic',
    },
  },
  {
    code: 'pro',
    name: 'Pro',
    priceCents: 2900,
    limits: {
      profiles: 3,
      seats: 3,
      alerts: null,
      askPerDay: 100,
      bidAssistPerMonth: null,
      pipeline: true,
      insights: 'full',
    },
  },
  {
    code: 'team',
    name: 'Team',
    priceCents: 7900,
    limits: {
      profiles: 10,
      seats: 10,
      alerts: null,
      askPerDay: 300,
      bidAssistPerMonth: null,
      pipeline: true,
      insights: 'full',
    },
  },
] as const;

export interface HarnessOptions {
  controllers?: ModuleMetadata['controllers'];
  providers?: ModuleMetadata['providers'];
  imports?: ModuleMetadata['imports'];
  overrideProviders?: { token: symbol; value: unknown }[];
}

export async function bootAuthApp(
  overrides: Record<string, string> = {},
  options: HarnessOptions = {},
): Promise<AuthHarness> {
  const infra = getTestInfra();
  const database = await createIsolatedDatabase(infra);
  const queuePrefix = uniqueRedisPrefix();
  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: database.urlFor('app_user'),
    REDIS_URL: infra.redisUrl,
    QUEUE_PREFIX: queuePrefix,
    APP_URL: APP_ORIGIN,
    BETTER_AUTH_SECRET: 'integration-test-secret-integration-test-secret',
    GOOGLE_CLIENT_ID: 'test-google-client-id',
    GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
    METRICS_PORT: '0',
    LOG_LEVEL: TEST_LOG_LEVEL,
    ...overrides,
  });
  const logger = createLogger({ level: TEST_LOG_LEVEL });
  const builder = Test.createTestingModule({
    imports: [AppModule.register(env, logger), ...(options.imports ?? [])],
    controllers: options.controllers ?? [],
    providers: options.providers ?? [],
  });
  for (const { token, value } of options.overrideProviders ?? []) {
    builder.overrideProvider(token).useValue(value);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createAdapter(env, logger), {
    rawBody: true,
  });
  configureApp(app, env);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  const admin = new pg.Client({ connectionString: database.url });
  await admin.connect();
  for (const plan of TEST_PLANS) {
    await admin.query(
      'insert into plans (code, name, price_cents, limits) values ($1, $2, $3, $4::jsonb) on conflict (code) do nothing',
      [plan.code, plan.name, plan.priceCents, JSON.stringify(plan.limits)],
    );
  }
  const connection = new Redis(infra.redisUrl, { maxRetriesPerRequest: null });
  const queue = new Queue('email', { connection, prefix: queuePrefix });
  let nextIp = 10;

  const emails = async (): Promise<EmailJob[]> => {
    const jobs = await queue.getJobs(
      ['waiting', 'active', 'delayed', 'completed', 'failed'],
      0,
      200,
      true,
    );
    return jobs.map((job) => job.data as EmailJob);
  };

  return {
    app,
    env,
    admin,
    databaseUrl: database.url,
    client: (ip) => new TestClient(app, ip ?? `198.51.100.${nextIp++}`),
    emails,
    async waitForEmail(template, to, after = 0) {
      const deadline = Date.now() + POLL_TIMEOUT_MS;
      while (Date.now() < deadline) {
        const matches = (await emails()).filter(
          (job) => job.template === template && job.to === to,
        );
        if (matches.length > after) return matches[matches.length - 1] as EmailJob;
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      }
      throw new Error(`no ${template} email for ${to}`);
    },
    async close() {
      await queue.close();
      connection.disconnect();
      await admin.end();
      await app.close();
      await database.drop();
    },
  };
}

export function totpFromUri(uri: string): string {
  const secret = new URL(uri).searchParams.get('secret') ?? '';
  return generateSync({ secret });
}

export function tokenFromUrl(url: string): string {
  const parsed = new URL(url);
  return parsed.searchParams.get('token') ?? parsed.pathname.split('/').pop() ?? '';
}

export function pathOf(url: string): string {
  const parsed = new URL(url);
  return `${parsed.pathname}${parsed.search}`;
}

export interface RegisteredUser {
  email: string;
  password: string;
  client: TestClient;
  userId: string;
}

let counter = 0;
export function uniqueEmail(label = 'user'): string {
  counter += 1;
  return `${label}-${counter}-${Date.now()}@example.com`;
}

export async function signUp(
  harness: AuthHarness,
  options: { email?: string; password?: string; name?: string; ip?: string } = {},
): Promise<RegisteredUser> {
  const email = options.email ?? uniqueEmail();
  const password = options.password ?? STRONG_PASSWORD;
  const client = harness.client(options.ip);
  const res = await client.send('POST', '/api/auth/sign-up/email', {
    body: {
      email,
      password,
      name: options.name ?? 'Ana Krause',
      callbackURL: `${APP_ORIGIN}/login?verified=1`,
    },
  });
  if (res.status !== 200)
    throw new Error(`sign-up failed ${res.status} ${JSON.stringify(res.body)}`);
  const row = await harness.admin.query<{ id: string }>('select id from "user" where email = $1', [
    email,
  ]);
  return { email, password, client, userId: row.rows[0]?.id ?? '' };
}

export async function verifyEmail(harness: AuthHarness, user: RegisteredUser): Promise<void> {
  const mail = await harness.waitForEmail('verify-email', user.email);
  if (mail.template !== 'verify-email') throw new Error('unexpected template');
  const res = await user.client.send('GET', pathOf(mail.props.url));
  if (res.status >= 400) throw new Error(`verify failed ${res.status} ${JSON.stringify(res.body)}`);
}

export async function signIn(
  user: RegisteredUser,
  password = user.password,
  client: TestClient = user.client,
): Promise<TestResponse> {
  return client.send('POST', '/api/auth/sign-in/email', { body: { email: user.email, password } });
}

export async function registerVerified(
  harness: AuthHarness,
  options: Parameters<typeof signUp>[1] = {},
): Promise<RegisteredUser> {
  const user = await signUp(harness, options);
  await verifyEmail(harness, user);
  const res = await signIn(user);
  if (res.status !== 200)
    throw new Error(`sign-in failed ${res.status} ${JSON.stringify(res.body)}`);
  return user;
}
