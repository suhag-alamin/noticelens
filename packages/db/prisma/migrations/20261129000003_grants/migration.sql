revoke all on function app.find_invite(text) from public;
revoke all on function app.refresh_insights() from public;
revoke create on schema public from public;

grant usage on schema public to app_user, app_worker;
grant usage on schema app to app_user, app_worker;
grant execute on function app.current_workspace(), app.current_user_id(), app.current_member_role(),
  app.has_role(member_role[]) to app_user, app_worker;
grant execute on function app.find_invite(text) to app_user;
grant execute on function app.refresh_insights() to app_worker;

-- app_user: read global data, full access to tenant tables (RLS filters rows)
grant select on buyers, tenders, tender_versions, tender_chunks, plans, insights_weekly to app_user;
grant select, insert, update, delete on workspaces, memberships, invites, subscriptions, usage_counters, files,
  notifications, company_profiles, profile_versions, matches, match_feedback, pipeline_items, comments,
  bid_decisions, chat_threads, chat_messages, alerts, alert_deliveries to app_user;
grant select, insert on pipeline_events, audit_events to app_user;
grant select on users to app_user;
grant insert (id, email, name, avatar_url, timezone) on users to app_user;
grant update (name, avatar_url, timezone, deleted_at) on users to app_user;
grant select, insert, update on stripe_events to app_user;
grant select on llm_calls, ingest_sources, ingest_runs, ingest_failures, eval_labels, eval_runs, eval_results to app_user;
grant insert on outbox to app_user;

-- app_worker: owns the global data pipeline, tenant writes need the workspace context
grant select, insert, update, delete on buyers, tenders, tender_versions, tender_chunks, ingest_sources,
  ingest_runs, ingest_failures, eval_labels, eval_runs, eval_results, llm_cache, outbox to app_worker;
grant select on plans, users, workspaces, memberships, subscriptions, company_profiles, profile_versions, alerts,
  files, pipeline_items to app_worker;
grant update (embedding) on profile_versions to app_worker;
grant select, insert, update on matches, notifications, alert_deliveries, usage_counters to app_worker;
grant select, insert on llm_calls, audit_events to app_worker;
