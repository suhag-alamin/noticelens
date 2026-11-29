#!/bin/sh
set -eu

: "${APP_MIGRATOR_PASSWORD:?APP_MIGRATOR_PASSWORD is required}"
: "${APP_USER_PASSWORD:?APP_USER_PASSWORD is required}"
: "${APP_WORKER_PASSWORD:?APP_WORKER_PASSWORD is required}"

psql -v ON_ERROR_STOP=1 \
  -v migrator_pw="$APP_MIGRATOR_PASSWORD" \
  -v user_pw="$APP_USER_PASSWORD" \
  -v worker_pw="$APP_WORKER_PASSWORD" \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
select set_config('init.app_migrator_password', :'migrator_pw', false),
       set_config('init.app_user_password', :'user_pw', false),
       set_config('init.app_worker_password', :'worker_pw', false) \gset
\i /opt/tenderlens/roles.sql
SQL
