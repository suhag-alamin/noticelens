select pg_advisory_xact_lock(727001);

do $$
declare
  spec record;
begin
  for spec in
    select * from (values
      ('app_migrator', current_setting('init.app_migrator_password')),
      ('app_user', current_setting('init.app_user_password')),
      ('app_worker', current_setting('init.app_worker_password'))
    ) as r(name, password)
  loop
    if not exists (select 1 from pg_roles where rolname = spec.name) then
      execute format('create role %I login nosuperuser nocreatedb nocreaterole noinherit nobypassrls', spec.name);
    end if;
    execute format('alter role %I with password %L', spec.name, spec.password);
  end loop;
end $$;

create extension if not exists vector;
create extension if not exists citext;

do $$
begin
  execute format('grant connect on database %I to app_migrator, app_user, app_worker', current_database());
  execute format('grant create on database %I to app_migrator', current_database());
end $$;

grant usage, create on schema public to app_migrator;
