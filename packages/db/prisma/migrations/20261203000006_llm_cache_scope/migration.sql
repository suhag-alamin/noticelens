alter table llm_cache add column workspace_id uuid references workspaces(id) on delete cascade;
create index llm_cache_workspace_id_idx on llm_cache (workspace_id) where workspace_id is not null;
create index llm_cache_expires_at_idx on llm_cache (expires_at) where expires_at is not null;

alter table llm_cache enable row level security;
alter table llm_cache force row level security;
create policy llm_cache_tenant on llm_cache
  using (workspace_id = app.current_workspace()) with check (workspace_id = app.current_workspace());
create policy llm_cache_shared_worker on llm_cache for all to app_worker
  using (workspace_id is null) with check (workspace_id is null);
create policy llm_cache_expired_select on llm_cache for select to app_worker
  using (expires_at is not null and expires_at <= now());
create policy llm_cache_expired_purge on llm_cache for delete to app_worker
  using (expires_at is not null and expires_at <= now());
