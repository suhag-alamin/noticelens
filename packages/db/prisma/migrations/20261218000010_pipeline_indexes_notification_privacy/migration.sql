create index notifications_user_id_idx on notifications (workspace_id, user_id, id desc);
create index notifications_unread_idx on notifications (workspace_id, user_id) where read_at is null;
create index pipeline_items_column_idx on pipeline_items (workspace_id, stage, position, id);
create index pipeline_items_assignee_idx on pipeline_items (workspace_id, assignee_id) where assignee_id is not null;
create index comments_item_idx on comments (workspace_id, item_id, id desc);
create index pipeline_events_item_idx on pipeline_events (workspace_id, item_id, id desc);

create policy notifications_own_select on notifications as restrictive for select to app_user
  using (user_id = app.current_user_id());
create policy notifications_own_update on notifications as restrictive for update to app_user
  using (user_id = app.current_user_id());
create policy notifications_own_delete on notifications as restrictive for delete to app_user
  using (user_id = app.current_user_id());
