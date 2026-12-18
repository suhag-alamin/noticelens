import { Test } from '@nestjs/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { handleOf } from '@noticelens/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/app';
import { createLogger } from '../src/logger/logger';
import { APP_ORIGIN, type AuthHarness, type RegisteredUser, bootAuthApp, registerVerified } from './helpers/auth-harness';
import { seedTender } from './helpers/pipeline-fixtures';
import { seedWorkspace } from './helpers/workspace-fixtures';

const READ_TIMEOUT_MS = 5_000;
const QUIET_MS = 600;
const SUBSCRIBE_SETTLE_MS = 150;

async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  needle: string,
  timeoutMs = READ_TIMEOUT_MS,
): Promise<string> {
  const decoder = new TextDecoder();
  let text = '';
  const deadline = Date.now() + timeoutMs;
  while (!text.includes(needle) && Date.now() < deadline) {
    const next = await Promise.race([
      reader.read(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), Math.max(deadline - Date.now(), 1))),
    ]);
    if (next === null || next.done) break;
    text += decoder.decode(next.value);
  }
  return text;
}

describe('notifications across two API instances', () => {
  let harness: AuthHarness;
  let second: NestFastifyApplication;
  let author: RegisteredUser;
  let mentioned: RegisteredUser;
  let bystander: RegisteredUser;
  let workspaceId = '';
  let itemId = '';
  let urlA = '';
  let urlB = '';

  const listenUrl = async (app: NestFastifyApplication): Promise<string> => {
    await app.listen(0, '127.0.0.1');
    return (await app.getUrl()).replace('[::1]', '127.0.0.1');
  };

  beforeAll(async () => {
    harness = await bootAuthApp();
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register(harness.env, createLogger({ level: 'silent' }))],
    }).compile();
    second = moduleRef.createNestApplication<NestFastifyApplication>(
      createAdapter(harness.env, createLogger({ level: 'silent' })),
      { rawBody: true },
    );
    configureApp(second, harness.env);
    await second.init();
    await second.getHttpAdapter().getInstance().ready();
    urlA = await listenUrl(harness.app);
    urlB = await listenUrl(second);

    author = await registerVerified(harness, { name: 'Ana Krause' });
    mentioned = await registerVerified(harness);
    bystander = await registerVerified(harness);
    workspaceId = (
      await seedWorkspace(
        harness,
        { [author.userId]: 'owner', [mentioned.userId]: 'member', [bystander.userId]: 'member' },
        'pro',
      )
    ).id;
    const tenderId = await seedTender(harness);
    const created = await author.client.send('POST', `/api/v1/w/${workspaceId}/pipeline`, {
      body: { tenderId },
    });
    itemId = (created.body as { id: string }).id;
  });

  afterAll(async () => {
    await second.close();
    await harness.close();
  });

  async function openStream(baseUrl: string, user: RegisteredUser) {
    const response = await fetch(`${baseUrl}/api/v1/w/${workspaceId}/events`, {
      headers: { cookie: user.client.cookieHeader() },
    });
    expect(response.status).toBe(200);
    const reader = response.body!.getReader();
    await readUntil(reader, ': connected');
    return reader;
  }

  async function commentOnA(body: string): Promise<void> {
    const csrf = await author.client.csrfToken();
    const response = await fetch(`${urlA}/api/v1/w/${workspaceId}/pipeline/${itemId}/comments`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: APP_ORIGIN,
        cookie: author.client.cookieHeader(),
        'x-csrf-token': csrf,
      },
      body: JSON.stringify({ body }),
    });
    expect(response.status).toBe(201);
  }

  it('pushes a mention made on instance A to the recipient connected to instance B', async () => {
    const recipient = await openStream(urlB, mentioned);
    const other = await openStream(urlB, bystander);
    await new Promise((resolve) => setTimeout(resolve, SUBSCRIBE_SETTLE_MS));

    await commentOnA(`@${handleOf(mentioned.email)} can you take a look?`);

    const received = await readUntil(recipient, 'event: notification');
    expect(received).toContain('event: notification');
    expect(received).toContain(`"userId":"${mentioned.userId}"`);
    expect(received).toContain('"kind":"mention"');
    const leaked = await readUntil(other, 'event: notification', QUIET_MS);
    expect(leaked).not.toContain('event: notification');
    expect(leaked).toContain('event: pipeline');

    await recipient.cancel();
    await other.cancel();
  });
});
