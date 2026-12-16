create table tender_ai_results (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind text not null check (kind in ('checklist', 'bid_assist')),
  profile_version_id uuid not null,
  tender_version_id uuid not null references tender_versions(id) on delete cascade,
  prompt_version text not null,
  result jsonb not null,
  requested_by text references users(id),
  created_at timestamptz not null default now(),
  primary key (workspace_id, kind, profile_version_id, tender_version_id, prompt_version),
  foreign key (workspace_id, profile_version_id) references profile_versions (workspace_id, id) on delete cascade
);
create index on tender_ai_results (tender_version_id);

alter table tender_ai_results enable row level security;
alter table tender_ai_results force row level security;
create policy tenant_isolation on tender_ai_results
  using (workspace_id = app.current_workspace())
  with check (workspace_id = app.current_workspace());

grant select on tender_ai_results to app_user;
grant select, insert on tender_ai_results to app_worker;
grant select, insert, update on bid_decisions to app_worker;
