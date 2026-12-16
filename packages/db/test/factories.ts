import { randomUUID } from 'node:crypto';
import { fakeEmbedding } from '../src/fake-embedding';
import { toVectorLiteral } from '../src/vector';

import { idOf, insertRow } from '../src/sql-rows';
import type { Queryable, Values } from '../src/sql-rows';

export { idOf, insertRow, insertRowQuietly } from '../src/sql-rows';
export type { Queryable, Row, Values } from '../src/sql-rows';

export interface SharedRefs {
  planCode: string;
  tenderId: string;
  tenderVersionId: string;
  spareTenderId: string;
}

export interface WorkspaceRefs extends SharedRefs {
  workspaceId: string;
  userId: string;
  profileId: string;
  profileVersionId: string;
  matchId: string;
  itemId: string;
  threadId: string;
}

let counter = 0;

export function seq(): number {
  counter += 1;
  return counter;
}

const NOW = '2026-11-29T00:00:00Z';
const LATER = '2026-12-31T00:00:00Z';

export const globalValues = {
  users: (): Values => {
    const n = seq();
    return { id: `user_${n}`, email: `user${n}@example.test`, name: `User ${n}` };
  },
  workspaces: (): Values => {
    const n = seq();
    return { id: randomUUID(), name: `Workspace ${n}`, slug: `workspace-${n}` };
  },
  plans: (): Values => {
    const n = seq();
    return { code: `plan_${n}`, name: `Plan ${n}`, price_cents: 0, limits: { profiles: 1 } };
  },
  stripe_events: (): Values => ({ event_id: `evt_${seq()}`, type: 'test.event', payload: {} }),
  outbox: (): Values => {
    const n = seq();
    return { queue: 'default', job_name: 'test', job_key: `job_${n}`, payload: {} };
  },
  ingest_sources: (): Values => ({ code: `source_${seq()}`, scope: {} }),
  ingest_runs: (sourceCode: string): Values => ({
    source_code: sourceCode,
    kind: 'scheduled',
    window_from: NOW,
    window_to: LATER,
  }),
  ingest_failures: (runId: string): Values => ({ run_id: runId, stage: 'fetch', error: 'boom' }),
  buyers: (): Values => {
    const n = seq();
    return { country: 'DE', name: `Buyer ${n}`, normalized_name: `buyer ${n}` };
  },
  tenders: (buyerId?: string): Values => ({
    ted_publication_number: `2026-${String(seq()).padStart(6, '0')}`,
    buyer_id: buyerId,
  }),
  tender_versions: (tenderId: string): Values => {
    const n = seq();
    return {
      tender_id: tenderId,
      content_hash: `hash_${n}`,
      raw: {},
      title_original: `Tender ${n}`,
      published_at: NOW,
      ted_url: `https://ted.europa.eu/notice/${n}`,
    };
  },
  tender_chunks: (tenderVersionId: string, ord = 0): Values => ({
    tender_version_id: tenderVersionId,
    ord,
    section: 'description',
    content: `Chunk ${ord} of ${tenderVersionId}`,
    char_start: 0,
    char_end: 10,
    embedding: toVectorLiteral(fakeEmbedding(`${tenderVersionId}:${ord}`)),
  }),
  eval_labels: (tenderVersionId: string): Values => ({
    dataset_version: 'tl-match-v1',
    tender_version_id: tenderVersionId,
    profile_key: `profile_${seq()}`,
    label: 'relevant',
    labeler: 'test',
  }),
  eval_runs: (): Values => ({ dataset_version: 'tl-match-v1', commit_sha: 'abc123', mode: 'replay', config: {} }),
  eval_results: (runId: string): Values => ({ run_id: runId, item_key: `item_${seq()}`, metric_group: 'match' }),
};

export const tenantValues = {
  workspaces: (): Values => globalValues.workspaces(),
  memberships: (r: WorkspaceRefs): Values => ({ workspace_id: r.workspaceId, user_id: r.userId, role: 'owner' }),
  invites: (r: WorkspaceRefs): Values => ({
    workspace_id: r.workspaceId,
    email: `invitee${seq()}@example.test`,
    token_hash: `token_${seq()}`,
    invited_by: r.userId,
    expires_at: LATER,
  }),
  subscriptions: (r: WorkspaceRefs): Values => ({ workspace_id: r.workspaceId, plan_code: r.planCode }),
  usage_counters: (r: WorkspaceRefs): Values => ({
    workspace_id: r.workspaceId,
    metric: `metric_${seq()}`,
    period_start: '2026-11-01',
  }),
  files: (r: WorkspaceRefs): Values => {
    const n = seq();
    return {
      workspace_id: r.workspaceId,
      uploaded_by: r.userId,
      storage_key: `files/${n}`,
      original_name: `file-${n}.pdf`,
      mime: 'application/pdf',
      size_bytes: 1024,
      sha256: `sha_${n}`,
    };
  },
  notifications: (r: WorkspaceRefs): Values => ({
    workspace_id: r.workspaceId,
    user_id: r.userId,
    kind: 'match_high',
    payload: {},
  }),
  company_profiles: (r: WorkspaceRefs): Values => ({ workspace_id: r.workspaceId, name: `Profile ${seq()}` }),
  profile_versions: (r: WorkspaceRefs): Values => ({
    workspace_id: r.workspaceId,
    profile_id: r.profileId,
    version: seq(),
    fields: {},
    preferences: {},
    embedding: toVectorLiteral(fakeEmbedding(`${r.workspaceId}:${r.profileId}`)),
    created_by: r.userId,
  }),
  matches: (r: WorkspaceRefs): Values => ({
    workspace_id: r.workspaceId,
    profile_version_id: r.profileVersionId,
    tender_version_id: r.tenderVersionId,
    feature_score: 50,
    features: {},
    final_score: 50,
    weights_version: 'w1',
  }),
  tender_ai_results: (r: WorkspaceRefs): Values => ({
    workspace_id: r.workspaceId,
    kind: 'checklist',
    profile_version_id: r.profileVersionId,
    tender_version_id: r.tenderVersionId,
    prompt_version: `v${seq()}`,
    result: { items: [] },
    requested_by: r.userId,
  }),
  match_feedback: (r: WorkspaceRefs): Values => ({
    match_id: r.matchId,
    workspace_id: r.workspaceId,
    user_id: r.userId,
    vote: 1,
  }),
  pipeline_items: (r: WorkspaceRefs): Values => ({
    workspace_id: r.workspaceId,
    tender_id: r.tenderId,
    created_by: r.userId,
  }),
  pipeline_events: (r: WorkspaceRefs): Values => ({
    workspace_id: r.workspaceId,
    item_id: r.itemId,
    actor_id: r.userId,
    kind: 'created',
  }),
  comments: (r: WorkspaceRefs): Values => ({
    workspace_id: r.workspaceId,
    item_id: r.itemId,
    author_id: r.userId,
    body: 'Looks promising',
  }),
  bid_decisions: (r: WorkspaceRefs): Values => ({ item_id: r.itemId, workspace_id: r.workspaceId }),
  chat_threads: (r: WorkspaceRefs): Values => ({
    workspace_id: r.workspaceId,
    user_id: r.userId,
    tender_version_id: r.tenderVersionId,
  }),
  chat_messages: (r: WorkspaceRefs): Values => ({
    workspace_id: r.workspaceId,
    thread_id: r.threadId,
    role: 'user',
    content: 'What is the deadline?',
  }),
  alerts: (r: WorkspaceRefs): Values => ({
    workspace_id: r.workspaceId,
    user_id: r.userId,
    profile_id: r.profileId,
  }),
  alert_deliveries: (r: WorkspaceRefs): Values => ({
    workspace_id: r.workspaceId,
    user_id: r.userId,
    kind: 'digest',
    period_key: `2026-11-${seq()}`,
  }),
  audit_events: (r: WorkspaceRefs): Values => ({ workspace_id: r.workspaceId, actor_id: r.userId, action: 'test' }),
  llm_calls: (r: WorkspaceRefs): Values => ({
    workspace_id: r.workspaceId,
    task: 'summary',
    prompt_version: 'v1',
    provider: 'fake',
    model: 'fake-1',
    status: 'ok',
  }),
  llm_cache: (r: WorkspaceRefs): Values => ({
    key: `cache_${seq()}`,
    task: 'summary',
    response: {},
    workspace_id: r.workspaceId,
    expires_at: LATER,
  }),
};

export const sharedCacheValues = (): Values => ({ key: `cache_${seq()}`, task: 'summary', response: {} });

export type TenantTable = keyof typeof tenantValues;

export async function createSharedTenderData(db: Queryable): Promise<SharedRefs> {
  const plan = await insertRow(db, 'plans', globalValues.plans());
  const buyer = await insertRow(db, 'buyers', globalValues.buyers());
  const tender = await insertRow(db, 'tenders', globalValues.tenders(idOf(buyer)));
  const spareTender = await insertRow(db, 'tenders', globalValues.tenders(idOf(buyer)));
  const version = await insertRow(db, 'tender_versions', globalValues.tender_versions(idOf(tender)));
  await insertRow(db, 'tender_chunks', globalValues.tender_chunks(idOf(version)));
  return {
    planCode: String(plan['code']),
    tenderId: idOf(tender),
    tenderVersionId: idOf(version),
    spareTenderId: idOf(spareTender),
  };
}

export async function seedWorkspaceWithData(db: Queryable, shared: SharedRefs): Promise<WorkspaceRefs> {
  const user = await insertRow(db, 'users', globalValues.users());
  const workspace = await insertRow(db, 'workspaces', globalValues.workspaces());
  const base = { ...shared, workspaceId: idOf(workspace), userId: idOf(user) };
  const partial = (extra: Partial<WorkspaceRefs>): WorkspaceRefs => ({
    profileId: '',
    profileVersionId: '',
    matchId: '',
    itemId: '',
    threadId: '',
    ...base,
    ...extra,
  });

  await insertRow(db, 'memberships', tenantValues.memberships(partial({})));
  await insertRow(db, 'invites', tenantValues.invites(partial({})));
  await insertRow(db, 'subscriptions', tenantValues.subscriptions(partial({})));
  await insertRow(db, 'usage_counters', tenantValues.usage_counters(partial({})));
  await insertRow(db, 'files', tenantValues.files(partial({})));
  await insertRow(db, 'notifications', tenantValues.notifications(partial({})));
  const profile = await insertRow(db, 'company_profiles', tenantValues.company_profiles(partial({})));
  const profileId = idOf(profile);
  const profileVersion = await insertRow(db, 'profile_versions', tenantValues.profile_versions(partial({ profileId })));
  const profileVersionId = idOf(profileVersion);
  await db.query('update company_profiles set current_version_id = $1 where id = $2', [profileVersionId, profileId]);
  const match = await insertRow(db, 'matches', tenantValues.matches(partial({ profileId, profileVersionId })));
  const matchId = idOf(match);
  await insertRow(db, 'match_feedback', tenantValues.match_feedback(partial({ matchId })));
  await insertRow(db, 'tender_ai_results', tenantValues.tender_ai_results(partial({ profileVersionId })));
  const item = await insertRow(db, 'pipeline_items', tenantValues.pipeline_items(partial({})));
  const itemId = idOf(item);
  await insertRow(db, 'pipeline_events', tenantValues.pipeline_events(partial({ itemId })));
  await insertRow(db, 'comments', tenantValues.comments(partial({ itemId })));
  await insertRow(db, 'bid_decisions', tenantValues.bid_decisions(partial({ itemId })));
  const thread = await insertRow(db, 'chat_threads', tenantValues.chat_threads(partial({})));
  const threadId = idOf(thread);
  await insertRow(db, 'chat_messages', tenantValues.chat_messages(partial({ threadId })));
  await insertRow(db, 'alerts', tenantValues.alerts(partial({ profileId })));
  await insertRow(db, 'alert_deliveries', tenantValues.alert_deliveries(partial({})));
  await insertRow(db, 'audit_events', tenantValues.audit_events(partial({})));
  await insertRow(db, 'llm_calls', tenantValues.llm_calls(partial({})));
  await insertRow(db, 'llm_cache', tenantValues.llm_cache(partial({})));

  return partial({ profileId, profileVersionId, matchId, itemId, threadId });
}
