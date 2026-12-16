import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { toVectorLiteral } from '@noticelens/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/app';
import { createLogger } from '../src/logger/logger';
import { CHAT_LLM, QUERY_EMBEDDER } from '../src/tokens';
import { APP_ORIGIN, type AuthHarness, type RegisteredUser, bootAuthApp, registerVerified } from './helpers/auth-harness';
import { createFakeChat } from './helpers/fake-chat-llm';
import { seedWorkspace } from './helpers/workspace-fixtures';

const DIMENSIONS = 384;

function vector(): number[] {
  const v = new Array<number>(DIMENSIONS).fill(0);
  v[0] = 1;
  return v;
}

describe('chat across two API instances', () => {
  const chat = createFakeChat();
  const overrides = [
    { token: CHAT_LLM, value: chat.llm },
    { token: QUERY_EMBEDDER, value: { embed: () => Promise.resolve(vector()) } },
  ];
  let harness: AuthHarness;
  let second: NestFastifyApplication;
  let owner: RegisteredUser;
  let workspaceId = '';
  let tenderId = '';
  let urlA = '';
  let urlB = '';

  const listenUrl = async (app: NestFastifyApplication): Promise<string> => {
    await app.listen(0, '127.0.0.1');
    return (await app.getUrl()).replace('[::1]', '127.0.0.1');
  };

  async function ask(baseUrl: string, message: string, threadId?: string): Promise<string> {
    const csrf = await owner.client.csrfToken();
    const response = await fetch(`${baseUrl}/api/v1/w/${workspaceId}/tenders/${tenderId}/chat`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: APP_ORIGIN,
        cookie: owner.client.cookieHeader(),
        'x-csrf-token': csrf,
      },
      body: JSON.stringify({ message, ...(threadId ? { threadId } : {}) }),
    });
    expect(response.status).toBe(200);
    return response.text();
  }

  const threadOf = (stream: string): string =>
    JSON.parse(stream.split('event: meta\ndata: ')[1]?.split('\n')[0] ?? '{}').threadId as string;

  beforeAll(async () => {
    harness = await bootAuthApp({}, { overrideProviders: overrides });
    const builder = Test.createTestingModule({
      imports: [AppModule.register(harness.env, createLogger({ level: 'silent' }))],
    });
    for (const { token, value } of overrides) builder.overrideProvider(token).useValue(value);
    const moduleRef = await builder.compile();
    second = moduleRef.createNestApplication<NestFastifyApplication>(
      createAdapter(harness.env, createLogger({ level: 'silent' })),
      { rawBody: true },
    );
    configureApp(second, harness.env);
    await second.init();
    await second.getHttpAdapter().getInstance().ready();
    urlA = await listenUrl(harness.app);
    urlB = await listenUrl(second);

    owner = await registerVerified(harness);
    workspaceId = (await seedWorkspace(harness, { [owner.userId]: 'owner' }, 'pro')).id;
    const buyer = await harness.admin.query<{ id: string }>(
      'insert into buyers (country, name, normalized_name) values ($1, $2, $3) returning id',
      ['DE', 'Buyer', `buyer ${randomUUID()}`],
    );
    const tender = await harness.admin.query<{ id: string }>(
      'insert into tenders (ted_publication_number, buyer_id) values ($1, $2) returning id',
      [`2026-${randomUUID().slice(0, 8)}`, buyer.rows[0]?.id],
    );
    tenderId = tender.rows[0]?.id ?? '';
    const version = await harness.admin.query<{ id: string }>(
      `insert into tender_versions (tender_id, content_hash, raw, title_original, title_en, country, cpv_codes,
         currency, published_at, deadline_at, ted_url, pipeline_state)
       values ($1, $2, '{}'::jsonb, 'T', 'T', 'DE', ARRAY['72212000'], 'EUR', now(), now() + interval '30 days',
               'https://ted.europa.eu/x', 'embedded') returning id`,
      [tenderId, randomUUID()],
    );
    await harness.admin.query(
      `insert into tender_chunks (tender_version_id, ord, section, content, char_start, char_end, embedding)
       values ($1, 0, 'description', 'The contract runs for 24 months.', 0, 33, $2::vector)`,
      [version.rows[0]?.id, toVectorLiteral(vector())],
    );
    chat.provider.answer = 'The contract runs for 24 months [1].';
  });

  afterAll(async () => {
    await second.close();
    await harness.close();
  });

  it('serves concurrent streams on both instances and continues a thread on the other one', async () => {
    const [a, b] = await Promise.all([ask(urlA, 'How long?'), ask(urlB, 'How long again?')]);
    for (const stream of [a, b]) {
      expect(stream).toContain('event: citation');
      expect(stream).toContain('event: done')
    }
    const threadId = threadOf(a);
    const continued = await ask(urlB, 'And the extension?', threadId);
    expect(threadOf(continued)).toBe(threadId);
    expect(chat.provider.requests.at(-1)?.user).toContain('history: user: How long? assistant:');

    const response = await fetch(`${urlA}/api/v1/w/${workspaceId}/chat/threads/${threadId}`, {
      headers: { origin: APP_ORIGIN, cookie: owner.client.cookieHeader() },
    });
    const body = (await response.json()) as { messages: unknown[] };
    expect(body.messages).toHaveLength(4);
  });
});
