import { Redis } from 'ioredis';
import { getTestInfra } from '@noticelens/db/test';
import { workspaceEventsChannel } from '@noticelens/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type AuthHarness,
  type RegisteredUser,
  bootAuthApp,
  registerVerified,
} from './helpers/auth-harness';
import { seedWorkspace } from './helpers/workspace-fixtures';

const READ_TIMEOUT_MS = 5_000;

async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  needle: string,
): Promise<string> {
  const decoder = new TextDecoder();
  let text = '';
  const deadline = Date.now() + READ_TIMEOUT_MS;
  while (!text.includes(needle) && Date.now() < deadline) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value);
  }
  return text;
}

describe('workspace events stream', () => {
  let harness: AuthHarness;
  let member: RegisteredUser;
  let outsider: RegisteredUser;
  let workspaceId: string;
  let baseUrl: string;
  let publisher: Redis;

  beforeAll(async () => {
    harness = await bootAuthApp();
    member = await registerVerified(harness);
    outsider = await registerVerified(harness);
    workspaceId = (await seedWorkspace(harness, { [member.userId]: 'member' })).id;
    await harness.app.listen(0, '127.0.0.1');
    baseUrl = (await harness.app.getUrl()).replace('[::1]', '127.0.0.1');
    publisher = new Redis(getTestInfra().redisUrl);
  });

  afterAll(async () => {
    publisher.disconnect();
    await harness.close();
  });

  it('streams published job events to workspace members', async () => {
    const response = await fetch(`${baseUrl}/api/v1/w/${workspaceId}/events`, {
      headers: { cookie: member.client.cookieHeader() },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const reader = response.body!.getReader();
    await readUntil(reader, ': connected');

    const event = { type: 'job', workspaceId, job: { jobId: 'j1', status: 'completed' } };
    await new Promise((resolve) => setTimeout(resolve, 100));
    await publisher.publish(workspaceEventsChannel(workspaceId), JSON.stringify(event));
    const text = await readUntil(reader, 'j1');
    expect(text).toContain('event: job');
    expect(text).toContain(JSON.stringify(event));
    await reader.cancel();
  });

  it('hides the stream from non-members and anonymous callers', async () => {
    const crossed = await fetch(`${baseUrl}/api/v1/w/${workspaceId}/events`, {
      headers: { cookie: outsider.client.cookieHeader() },
    });
    expect(crossed.status).toBe(404);
    const anonymous = await fetch(`${baseUrl}/api/v1/w/${workspaceId}/events`);
    expect(anonymous.status).toBe(401);
  });
});
