do $$
declare t text;
begin
  foreach t in array array['memberships','invites','subscriptions','usage_counters','files','notifications',
    'company_profiles','profile_versions','matches','match_feedback','pipeline_items','pipeline_events',
    'comments','bid_decisions','chat_threads','chat_messages','alerts','alert_deliveries']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format($p$create policy tenant_isolation on %I
      using (workspace_id = app.current_workspace())
      with check (workspace_id = app.current_workspace())$p$, t);
  end loop;
end $$;

-- a user may list their own memberships across workspaces (workspace switcher)
create policy own_memberships on memberships for select using (user_id = app.current_user_id());

-- the role of the current user in the current workspace, read through the caller's own select access
create or replace function app.current_member_role() returns member_role
language sql stable as $$
  select role from memberships where workspace_id = app.current_workspace() and user_id = app.current_user_id() $$;

create or replace function app.has_role(variadic roles member_role[]) returns boolean
language sql stable as $$ select coalesce(app.current_member_role() = any(roles), false) $$;

-- workspaces: the current one, or any the user belongs to (read only)
alter table workspaces enable row level security;
alter table workspaces force row level security;
create policy ws_current_select on workspaces for select using (id = app.current_workspace());
create policy ws_current_insert on workspaces for insert with check (id = app.current_workspace());
create policy ws_current_update on workspaces for update
  using (id = app.current_workspace() and app.has_role('owner', 'admin'))
  with check (id = app.current_workspace());
create policy ws_current_delete on workspaces for delete
  using (id = app.current_workspace() and app.has_role('owner'));
create policy ws_member_read on workspaces for select using (
  exists (select 1 from memberships m where m.workspace_id = workspaces.id and m.user_id = app.current_user_id()));
-- creating a workspace: the app generates the id, sets app.workspace_id to it, then inserts workspace + owner membership in one transaction.

-- audit_events: append only. Rows without a workspace (failed logins, platform events) can be written but not read by the app roles.
alter table audit_events enable row level security;
alter table audit_events force row level security;
create policy audit_select on audit_events for select using (workspace_id = app.current_workspace());
create policy audit_insert on audit_events for insert
  with check (workspace_id is null or workspace_id = app.current_workspace());

-- llm_calls: written by the worker. Tenant rows need the workspace context, global rows (null workspace) are worker only.
alter table llm_calls enable row level security;
alter table llm_calls force row level security;
create policy llm_calls_tenant on llm_calls
  using (workspace_id = app.current_workspace()) with check (workspace_id = app.current_workspace());
create policy llm_calls_global_worker on llm_calls for all to app_worker
  using (workspace_id is null) with check (workspace_id is null);

-- the worker fans out across workspaces (matching, digests): read only, writes still need the workspace context
do $$
declare t text;
begin
  foreach t in array array['workspaces','memberships','subscriptions','company_profiles','profile_versions','alerts']
  loop
    execute format('create policy worker_read on %I for select to app_worker using (true)', t);
  end loop;
end $$;

-- the database enforces the role matrix too, so an API bug cannot turn a viewer into a writer.
-- Restrictive policies apply on top of tenant_isolation and only to app_user, the worker is not a person.
do $$
declare t text;
begin
  foreach t in array array['files','company_profiles','profile_versions','matches','match_feedback',
    'pipeline_items','pipeline_events','comments','bid_decisions','chat_threads','chat_messages','alerts',
    'alert_deliveries']
  loop
    execute format($p$create policy writers_insert on %I as restrictive for insert to app_user
      with check (app.has_role('owner', 'admin', 'member'))$p$, t);
    execute format($p$create policy writers_update on %I as restrictive for update to app_user
      using (app.has_role('owner', 'admin', 'member'))$p$, t);
    execute format($p$create policy writers_delete on %I as restrictive for delete to app_user
      using (app.has_role('owner', 'admin', 'member'))$p$, t);
  end loop;
end $$;

-- membership changes: owner and admin only, owners are made by owners.
-- A workspace without members can take its first owner, and an invited user can accept a valid invite.
create policy members_insert on memberships as restrictive for insert to app_user
  with check (
    (app.has_role('owner', 'admin') and (role <> 'owner' or app.has_role('owner')))
    or (user_id = app.current_user_id() and role = 'owner'
        and not exists (select 1 from memberships m where m.workspace_id = memberships.workspace_id))
    or (user_id = app.current_user_id() and exists (
        select 1 from invites i
        where i.workspace_id = memberships.workspace_id and i.role = memberships.role
          and i.token_hash = current_setting('app.invite_token_hash', true)
          and i.accepted_at is null and i.expires_at > now())));
create policy members_update on memberships as restrictive for update to app_user
  using (app.has_role('owner', 'admin'))
  with check (role <> 'owner' or app.has_role('owner'));
create policy members_delete on memberships as restrictive for delete to app_user
  using (app.has_role('owner', 'admin') or user_id = app.current_user_id());

create policy invites_insert on invites as restrictive for insert to app_user
  with check (app.has_role('owner', 'admin') and (role <> 'owner' or app.has_role('owner')));
create policy invites_update on invites as restrictive for update to app_user
  using (app.has_role('owner', 'admin') or token_hash = current_setting('app.invite_token_hash', true));
create policy invites_delete on invites as restrictive for delete to app_user
  using (app.has_role('owner', 'admin'));

-- platform admins read audit events and llm calls across workspaces. The flag is not writable by app_user.
create policy audit_admin_read on audit_events for select to app_user
  using (exists (select 1 from users u where u.id = app.current_user_id() and u.is_platform_admin));
create policy llm_calls_admin_read on llm_calls for select to app_user
  using (exists (select 1 from users u where u.id = app.current_user_id() and u.is_platform_admin));

-- invites are looked up by token before the user is a member. The function sets a transaction-local
-- token hash that the invite_by_token policy compares against, so no role needs BYPASSRLS.
create policy invite_by_token on invites for select
  using (token_hash = current_setting('app.invite_token_hash', true));

create or replace function app.find_invite(p_token_hash text)
returns table (id uuid, workspace_id uuid, email citext, role member_role, expires_at timestamptz, accepted_at timestamptz)
language plpgsql volatile security definer set search_path = pg_catalog, public as $$
begin
  perform set_config('app.invite_token_hash', p_token_hash, true);
  return query
    select i.id, i.workspace_id, i.email, i.role, i.expires_at, i.accepted_at
    from invites i where i.token_hash = p_token_hash;
end $$;

-- the materialized view is owned by app_migrator, so refreshing goes through a definer function
create or replace function app.refresh_insights() returns void
language sql security definer set search_path = pg_catalog, public as $$ refresh materialized view concurrently insights_weekly $$;
