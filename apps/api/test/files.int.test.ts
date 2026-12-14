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

const ELEVEN_MB = 11 * 1024 * 1024;

describe('FR-PRF-01 file uploads', () => {
  let harness: AuthHarness;
  let storage: MemoryStorage;
  let member: RegisteredUser;
  let viewer: RegisteredUser;
  let outsider: RegisteredUser;
  let workspaceId: string;

  beforeAll(async () => {
    storage = new MemoryStorage();
    harness = await bootAuthApp(
      { UPLOADS_PER_HOUR: '5' },
      { overrideProviders: [{ token: OBJECT_STORAGE, value: storage }] },
    );
    member = await registerVerified(harness);
    viewer = await registerVerified(harness);
    outsider = await registerVerified(harness);
    workspaceId = (
      await seedWorkspace(harness, { [member.userId]: 'member', [viewer.userId]: 'viewer' })
    ).id;
  });

  afterAll(async () => {
    await harness.close();
  });

  function upload(user: RegisteredUser, name: string, content: Buffer, id = workspaceId) {
    const payload = multipartFile(name, content);
    return user.client.send('POST', `/api/v1/w/${id}/files`, {
      rawBody: payload.body,
      headers: payload.headers,
    });
  }

  it('stores a PDF under a random key and returns metadata', async () => {
    const res = await upload(member, '../../evil name.pdf', SAMPLE_PDF);
    expect(res.status).toBe(201);
    const file = res.body as { id: string; originalName: string; mime: string; sha256: string };
    expect(file.mime).toBe('application/pdf');
    expect(file.originalName).not.toContain('/');
    const row = await harness.admin.query<{ storage_key: string; workspace_id: string }>(
      'select storage_key, workspace_id from files where id = $1',
      [file.id],
    );
    const key = row.rows[0]?.storage_key ?? '';
    expect(key.startsWith(`${workspaceId}/`)).toBe(true);
    expect(key).not.toContain('evil');
    expect(storage.has(key)).toBe(true);
  });

  it('rejects wrong magic bytes even with a pdf extension', async () => {
    const res = await upload(member, 'resume.pdf', Buffer.from('MZ not a pdf at all'));
    expect(res.status).toBe(422);
    expect((res.body as { error: { code: string } }).error.code).toBe('UPLOAD_INVALID');
  });

  it('rejects files over 10 MB', async () => {
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(ELEVEN_MB, 0x20)]);
    const res = await upload(member, 'big.pdf', big);
    expect(res.status).toBe(422);
    expect((res.body as { error: { code: string } }).error.code).toBe('UPLOAD_INVALID');
  });

  it('rejects viewers and hides the workspace from non-members', async () => {
    expect((await upload(viewer, 'a.pdf', SAMPLE_PDF)).status).toBe(403);
    expect((await upload(outsider, 'a.pdf', SAMPLE_PDF)).status).toBe(404);
  });

  it('requires authentication', async () => {
    const anonymous = harness.client();
    const payload = multipartFile('a.pdf', SAMPLE_PDF);
    const res = await anonymous.send('POST', `/api/v1/w/${workspaceId}/files`, {
      rawBody: payload.body,
      headers: payload.headers,
    });
    expect(res.status).toBe(401);
  });

  it('returns a signed url for a stored file and 404 across workspaces', async () => {
    const created = await upload(member, 'cap.pdf', SAMPLE_PDF);
    const { id } = created.body as { id: string };
    const ok = await member.client.send('GET', `/api/v1/w/${workspaceId}/files/${id}/url`);
    expect(ok.status).toBe(200);
    expect((ok.body as { expiresInSeconds: number }).expiresInSeconds).toBe(300);

    const other = await seedWorkspace(harness, { [outsider.userId]: 'member' });
    const crossed = await outsider.client.send('GET', `/api/v1/w/${other.id}/files/${id}/url`);
    expect(crossed.status).toBe(404);
  });

  it('limits uploads per user per hour', async () => {
    const limited = await registerVerified(harness);
    const ws = (await seedWorkspace(harness, { [limited.userId]: 'member' })).id;
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      statuses.push((await upload(limited, 'a.pdf', SAMPLE_PDF, ws)).status);
    }
    expect(statuses.slice(0, 5).every((status) => status === 201)).toBe(true);
    expect(statuses[5]).toBe(429);
  });
});
