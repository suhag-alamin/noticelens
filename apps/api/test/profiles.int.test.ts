import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MemoryStorage } from '../src/storage/memory-storage';
import { OBJECT_STORAGE } from '../src/tokens';
import {
  type AuthHarness,
  type RegisteredUser,
  bootAuthApp,
  registerVerified,
} from './helpers/auth-harness';
import { SAMPLE_PDF, multipartFile } from './helpers/multipart';
import { seedWorkspace } from './helpers/workspace-fixtures';

const fields = {
  summary: 'We build accessible public sector web platforms across Europe.',
  services: ['Web development'],
  sectors: ['Public administration'],
  technologies: ['TypeScript'],
  certifications: ['ISO 27001'],
  pastClients: ['City of Lyon'],
};
const preferences = {
  countries: ['FR', 'DE'],
  languages: ['en'],
  valueMinEur: 50_000,
  valueMaxEur: 500_000,
  cpvCodes: ['72212000'],
};
const profileBody = { name: 'Acme Digital', fields, preferences };

interface ProfileBody {
  id: string;
  version: number;
  services: string[];
  versions: { version: number }[];
}

describe('FR-PRF profiles', () => {
  let harness: AuthHarness;
  let owner: RegisteredUser;
  let viewer: RegisteredUser;
  let outsider: RegisteredUser;
  let workspaceId: string;
  let proId: string;

  const path = (suffix = '', id = workspaceId) => `/api/v1/w/${id}/profiles${suffix}`;

  beforeAll(async () => {
    harness = await bootAuthApp(
      { EXTRACTS_PER_MINUTE: '3' },
      { overrideProviders: [{ token: OBJECT_STORAGE, value: new MemoryStorage() }] },
    );
    owner = await registerVerified(harness);
    viewer = await registerVerified(harness);
    outsider = await registerVerified(harness);
    workspaceId = (
      await seedWorkspace(harness, { [owner.userId]: 'owner', [viewer.userId]: 'viewer' })
    ).id;
    proId = (await seedWorkspace(harness, { [owner.userId]: 'owner' }, 'pro')).id;
  });

  afterAll(async () => {
    await harness.close();
  });

  it('FR-PRF-01 creates version 1 and queues an embed job through the outbox', async () => {
    const res = await owner.client.send('POST', path(), { body: profileBody });
    expect(res.status).toBe(201);
    const profile = res.body as ProfileBody;
    expect(profile.version).toBe(1);
    expect(profile.versions).toHaveLength(1);

    const outbox = await harness.admin.query<{ queue: string; job_name: string; payload: { profileVersionId: string } }>(
      "select queue, job_name, payload from outbox where job_name = 'profile.embed'",
    );
    expect(outbox.rows).toHaveLength(1);
    expect(outbox.rows[0]?.queue).toBe('profile');
    const pointer = await harness.admin.query<{ current_version_id: string }>(
      'select current_version_id from company_profiles where id = $1',
      [profile.id],
    );
    expect(pointer.rows[0]?.current_version_id).toBe(outbox.rows[0]?.payload.profileVersionId);
  });

  it('FR-PRF-02 creates a new version on edit and moves the pointer', async () => {
    const [existing] = (
      (await owner.client.send('GET', path())).body as { items: ProfileBody[] }
    ).items;
    const res = await owner.client.send('PUT', path(`/${existing?.id}`), {
      body: {
        ...profileBody,
        fields: { ...fields, services: ['Web development', 'UX research'] },
        expectedVersion: 1,
      },
    });
    expect(res.status).toBe(200);
    const updated = res.body as ProfileBody;
    expect(updated.version).toBe(2);
    expect(updated.services).toEqual(['Web development', 'UX research']);
    expect(updated.versions.map((v) => v.version)).toEqual([2, 1]);
    const embeds = await harness.admin.query(
      "select 1 from outbox where job_name = 'profile.embed'",
    );
    expect(embeds.rowCount).toBe(2);
  });

  it('rejects a stale expected version', async () => {
    const [existing] = (
      (await owner.client.send('GET', path())).body as { items: ProfileBody[] }
    ).items;
    const res = await owner.client.send('PUT', path(`/${existing?.id}`), {
      body: { ...profileBody, expectedVersion: 1 },
    });
    expect(res.status).toBe(409);
    expect((res.body as { error: { code: string } }).error.code).toBe('CONFLICT_STALE');
  });

  it('FR-PRF-03 enforces the plan limit and returns upgrade details', async () => {
    const res = await owner.client.send('POST', path(), { body: profileBody });
    expect(res.status).toBe(402);
    const error = (res.body as { error: { code: string; details: Record<string, unknown> } }).error;
    expect(error.code).toBe('PLAN_LIMIT_REACHED');
    expect(error.details['metric']).toBe('profiles');
    expect(error.details['limit']).toBe(1);
  });

  it('FR-PRF-03 enforces the limit under concurrent creates', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => owner.client.send('POST', path('', proId), { body: profileBody })),
    );
    const created = results.filter((r) => r.status === 201).length;
    const limited = results.filter((r) => r.status === 402).length;
    expect(created).toBe(3);
    expect(limited).toBe(5);
  });

  it('frees quota when a profile is soft deleted', async () => {
    const [existing] = (
      (await owner.client.send('GET', path())).body as { items: ProfileBody[] }
    ).items;
    expect((await owner.client.send('DELETE', path(`/${existing?.id}`))).status).toBe(204);
    expect((await owner.client.send('GET', path(`/${existing?.id}`))).status).toBe(200);
    const list = (await owner.client.send('GET', path())).body as { items: ProfileBody[] };
    expect(list.items).toHaveLength(0);
    expect((await owner.client.send('POST', path(), { body: profileBody })).status).toBe(201);
  });

  it('keeps profiles inside their workspace and role rules', async () => {
    const list = (await owner.client.send('GET', path())).body as { items: ProfileBody[] };
    const id = list.items[0]?.id ?? '';
    expect((await outsider.client.send('GET', path(`/${id}`))).status).toBe(404);
    const otherWorkspace = (await seedWorkspace(harness, { [outsider.userId]: 'owner' })).id;
    expect((await outsider.client.send('GET', path(`/${id}`, otherWorkspace))).status).toBe(404);
    expect((await viewer.client.send('GET', path())).status).toBe(200);
    expect((await viewer.client.send('POST', path(), { body: profileBody })).status).toBe(403);
    expect(
      (await harness.client().send('GET', path())).status,
    ).toBe(401);
  });

  it('rejects invalid bodies', async () => {
    const res = await owner.client.send('POST', path('', proId), {
      body: { ...profileBody, preferences: { ...preferences, valueMinEur: 10, valueMaxEur: 1 } },
    });
    expect(res.status).toBe(422);
  });

  it('FR-PRF-01 queues an extraction and scopes job status to the workspace', async () => {
    const payload = multipartFile('capability.pdf', SAMPLE_PDF);
    const file = (
      await owner.client.send('POST', `/api/v1/w/${workspaceId}/files`, {
        rawBody: payload.body,
        headers: payload.headers,
      })
    ).body as { id: string };

    const res = await owner.client.send('POST', path('/extract'), { body: { fileId: file.id } });
    expect(res.status).toBe(202);
    const { jobId } = res.body as { jobId: string };

    const status = await owner.client.send('GET', `/api/v1/w/${workspaceId}/jobs/${jobId}`);
    expect(status.status).toBe(200);
    expect((status.body as { status: string }).status).toBe('queued');

    await seedWorkspace(harness, { [owner.userId]: 'owner' });
    const crossed = await owner.client.send('GET', `/api/v1/w/${proId}/jobs/${jobId}`);
    expect(crossed.status).toBe(404);

    const same = await owner.client.send('POST', path('/extract'), { body: { fileId: file.id } });
    expect((same.body as { jobId: string }).jobId).toBe(jobId);
  });

  it('validates the extract request and rate limits it', async () => {
    expect((await owner.client.send('POST', path('/extract'), { body: {} })).status).toBe(422);
    const unknownFile = await owner.client.send('POST', path('/extract'), {
      body: { fileId: '019e0000-0000-7000-8000-000000000000' },
    });
    expect([404, 429]).toContain(unknownFile.status);
    const statuses: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      statuses.push(
        (await owner.client.send('POST', path('/extract'), { body: { text: 'x'.repeat(80) + i } }))
          .status,
      );
    }
    expect(statuses).toContain(429);
  });
});
