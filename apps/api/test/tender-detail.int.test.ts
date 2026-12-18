import { randomUUID } from 'node:crypto';
import { toVectorLiteral } from '@noticelens/db';
import { getTestInfra } from '@noticelens/db/test';
import { bidAssistJobKey, checklistJobKey, entitlementCacheKey } from '@noticelens/shared';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TENDER_AI_QUEUE } from '../src/tokens';
import {
  type AuthHarness,
  type RegisteredUser,
  bootAuthApp,
  registerVerified,
} from './helpers/auth-harness';
import { seedWorkspace } from './helpers/workspace-fixtures';

const DIMENSIONS = 384;
const NOTICE = 'The supplier must hold ISO 27001 certification and provide three references.';

function atAngle(theta: number): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);
  vector[0] = Math.cos(theta);
  vector[1] = Math.sin(theta);
  return vector;
}

class FakeTenderAiQueue {
  readonly jobs: Array<{ name: string; jobKey: string }> = [];

  isInFlight(jobKey: string): Promise<boolean> {
    return Promise.resolve(this.jobs.some((job) => job.jobKey === jobKey));
  }

  enqueue(name: string, payload: { jobKey: string }): Promise<string> {
    if (!this.jobs.some((job) => job.jobKey === payload.jobKey)) {
      this.jobs.push({ name, jobKey: payload.jobKey });
    }
    return Promise.resolve(payload.jobKey);
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}

interface SeededTender {
  tenderId: string;
  versionId: string;
}

describe('tender detail API', () => {
  const queue = new FakeTenderAiQueue();
  let harness: AuthHarness;
  let owner: RegisteredUser;
  let viewer: RegisteredUser;
  let outsider: RegisteredUser;
  let workspaceId: string;
  let otherWorkspaceId: string;
  let profileId: string;
  let profileVersionId: string;
  let main: SeededTender;
  let similarIds: Record<string, string>;

  const base = (id = workspaceId) => `/api/v1/w/${id}`;

  async function addProfile(ws: string, userId: string): Promise<{ profileId: string; versionId: string }> {
    const profile = await harness.admin.query<{ id: string }>(
      'insert into company_profiles (workspace_id, name) values ($1, $2) returning id',
      [ws, 'Acme'],
    );
    const pid = profile.rows[0]?.id ?? '';
    const version = await harness.admin.query<{ id: string }>(
      `insert into profile_versions (workspace_id, profile_id, version, fields, preferences, created_by)
       values ($1, $2, 1, '{}'::jsonb, '{}'::jsonb, $3) returning id`,
      [ws, pid, userId],
    );
    const vid = version.rows[0]?.id ?? '';
    await harness.admin.query('update company_profiles set current_version_id = $1 where id = $2', [vid, pid]);
    return { profileId: pid, versionId: vid };
  }

  async function addTender(
    theta: number,
    options: { deadlineDays?: number; requirements?: unknown; state?: string; archived?: boolean } = {},
  ): Promise<SeededTender> {
    const buyer = await harness.admin.query<{ id: string }>(
      'insert into buyers (country, name, normalized_name) values ($1, $2, $3) returning id',
      ['DE', 'Buyer', `buyer ${randomUUID()}`],
    );
    const tender = await harness.admin.query<{ id: string }>(
      'insert into tenders (ted_publication_number, buyer_id) values ($1, $2) returning id',
      [`2026-${randomUUID().slice(0, 8)}`, buyer.rows[0]?.id],
    );
    const version = await harness.admin.query<{ id: string }>(
      `insert into tender_versions (tender_id, content_hash, raw, title_original, title_en, description_en,
         country, cpv_codes, currency, published_at, deadline_at, ted_url, pipeline_state, requirements, archived_at)
       values ($1, $2, '{}'::jsonb, 'T', 'T', $3, 'DE', ARRAY['72212000'], 'EUR', now() - interval '1 day',
               now() + ($4 || ' days')::interval, 'https://ted.europa.eu/x', $5, $6::jsonb, $7::timestamptz) returning id`,
      [
        tender.rows[0]?.id,
        randomUUID(),
        NOTICE,
        String(options.deadlineDays ?? 30),
        options.state ?? 'embedded',
        options.requirements === undefined ? null : JSON.stringify(options.requirements),
        options.archived ? new Date().toISOString() : null,
      ],
    );
    const versionId = version.rows[0]?.id ?? '';
    await harness.admin.query(
      `insert into tender_chunks (tender_version_id, ord, section, content, char_start, char_end, embedding)
       values ($1, 0, 'description', $2, 0, $3, $4::vector)`,
      [versionId, NOTICE, NOTICE.length, toVectorLiteral(atAngle(theta))],
    );
    return { tenderId: tender.rows[0]?.id ?? '', versionId };
  }

  beforeAll(async () => {
    harness = await bootAuthApp({}, { overrideProviders: [{ token: TENDER_AI_QUEUE, value: queue }] });
    owner = await registerVerified(harness);
    viewer = await registerVerified(harness);
    outsider = await registerVerified(harness);
    workspaceId = (await seedWorkspace(harness, { [owner.userId]: 'owner', [viewer.userId]: 'viewer' })).id;
    otherWorkspaceId = (await seedWorkspace(harness, { [outsider.userId]: 'owner' })).id;
    const profile = await addProfile(workspaceId, owner.userId);
    profileId = profile.profileId;
    profileVersionId = profile.versionId;

    main = await addTender(0.5, {
      requirements: [
        { id: 'r1', text: 'ISO 27001', category: 'certification', mandatory: true, quote: 'ISO 27001 certification' },
      ],
    });
    similarIds = {
      near: (await addTender(0.52)).tenderId,
      far: (await addTender(1.2)).tenderId,
      expired: (await addTender(0.51, { deadlineDays: -2 })).tenderId,
      archived: (await addTender(0.51, { archived: true })).tenderId,
    };
    await harness.admin.query(
      "update plans set limits = jsonb_set(limits, '{bidAssistPerMonth}', '1') where code = 'free'",
    );
  });

  afterAll(async () => {
    await harness.close();
  });

  it('returns the tender with passages and requirements', async () => {
    const res = await owner.client.send('GET', `${base()}/tenders/${main.tenderId}?profileId=${profileId}`);
    const body = res.body as {
      textEn: string;
      passages: unknown[];
      requirements: Array<{ id: string; passageId: string | null }>;
      checklistStatus: string;
      pipeline: unknown;
    };

    expect(res.status).toBe(200);
    expect(body.textEn).toBe(NOTICE);
    expect(body.passages).toHaveLength(1);
    expect(body.requirements[0]).toMatchObject({ id: 'r1' });
    expect(body.requirements[0]?.passageId).not.toBeNull();
    expect(body.pipeline).toBeNull();
  });

  it('queues the summary once and the checklist only after a match exists', async () => {
    await owner.client.send('GET', `${base()}/tenders/${main.tenderId}?profileId=${profileId}`);
    await owner.client.send('GET', `${base()}/tenders/${main.tenderId}?profileId=${profileId}`);

    const outbox = await harness.admin.query(
      "select 1 from outbox where queue = 'enrich' and payload->>'tenderVersionId' = $1",
      [main.versionId],
    );
    const checklistKey = checklistJobKey(profileVersionId, main.versionId);

    expect(outbox.rowCount).toBe(1);
    expect(queue.jobs.filter((job) => job.jobKey === checklistKey)).toHaveLength(1);
  });

  it('returns 404 for another workspace and for an unknown id', async () => {
    const cross = await outsider.client.send('GET', `${base(otherWorkspaceId)}/tenders/${randomUUID()}`);
    const foreignProfile = await outsider.client.send(
      'GET',
      `${base(otherWorkspaceId)}/tenders/${main.tenderId}?profileId=${profileId}`,
    );

    expect(cross.status).toBe(404);
    expect(foreignProfile.status).toBe(404);
  });

  it('lists similar tenders without itself, expired or archived ones', async () => {
    const res = await owner.client.send('GET', `${base()}/tenders/${main.tenderId}/similar`);
    const ids = (res.body as Array<{ tender: { id: string } }>).map((item) => item.tender.id);

    expect(res.status).toBe(200);
    expect(ids).toContain(similarIds['near']);
    expect(ids).toContain(similarIds['far']);
    expect(ids).not.toContain(main.tenderId);
    expect(ids).not.toContain(similarIds['expired']);
    expect(ids).not.toContain(similarIds['archived']);
    expect(ids.length).toBeLessThanOrEqual(5);
  });

  describe('bid assist', () => {
    const post = (user: RegisteredUser, profile = profileId) =>
      user.client.send('POST', `${base()}/tenders/${main.tenderId}/bid-assist`, { body: { profileId: profile } });

    it('does not let a viewer run it', async () => {
      expect((await post(viewer)).status).toBe(403);
    });

    it('allows the first run, dedupes a repeat and blocks a new profile version', async () => {
      const first = await post(owner);
      const repeat = await post(owner);
      const key = bidAssistJobKey(profileVersionId, main.versionId);

      expect(first.body).toMatchObject({ status: 'queued', jobId: key });
      expect(repeat.body).toMatchObject({ status: 'queued', jobId: key });
      expect(queue.jobs.filter((job) => job.jobKey === key)).toHaveLength(1);

      const next = await harness.admin.query<{ id: string }>(
        `insert into profile_versions (workspace_id, profile_id, version, fields, preferences, created_by)
         values ($1, $2, 2, '{}'::jsonb, '{}'::jsonb, $3) returning id`,
        [workspaceId, profileId, owner.userId],
      );
      await harness.admin.query('update company_profiles set current_version_id = $1 where id = $2', [
        next.rows[0]?.id,
        profileId,
      ]);
      const blocked = await post(owner);

      expect(blocked.status).toBe(402);
      expect(blocked.body).toMatchObject({ error: { code: 'PLAN_LIMIT_REACHED' } });
    });
  });

  describe('pipeline', () => {
    beforeAll(async () => {
      await harness.admin.query("update subscriptions set plan_code = 'pro' where workspace_id = $1", [workspaceId]);
      const redis = new Redis(getTestInfra().redisUrl);
      await redis.del(entitlementCacheKey(harness.env.QUEUE_PREFIX, workspaceId));
      redis.disconnect();
    });

    it('creates an item once and upserts the decision', async () => {
      const payload = { body: { tenderId: main.tenderId, profileId } };
      const first = await owner.client.send('POST', `${base()}/pipeline`, payload);
      const second = await owner.client.send('POST', `${base()}/pipeline`, payload);
      const itemId = (first.body as { id: string }).id;

      expect((second.body as { id: string }).id).toBe(itemId);

      await owner.client.send('PUT', `${base()}/pipeline/${itemId}/decision`, {
        body: { decision: 'maybe', reason: 'Needs review' },
      });
      const updated = await owner.client.send('PUT', `${base()}/pipeline/${itemId}/decision`, {
        body: { decision: 'bid', reason: 'Strong fit' },
      });
      const rows = await harness.admin.query('select decision, reason from bid_decisions where item_id = $1', [itemId]);

      expect(updated.status).toBe(200);
      expect(rows.rows).toEqual([{ decision: 'bid', reason: 'Strong fit' }]);
    });

    it('rejects a viewer', async () => {
      const res = await viewer.client.send('POST', `${base()}/pipeline`, { body: { tenderId: main.tenderId } });
      expect(res.status).toBe(403);
    });
  });
});
