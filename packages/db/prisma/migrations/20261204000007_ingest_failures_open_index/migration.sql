update ingest_failures
set resolved_at = now()
where id in (
  select id from (
    select id, row_number() over (partition by publication_number, stage order by created_at desc, id desc) as position
    from ingest_failures
    where resolved_at is null and publication_number is not null
  ) ranked
  where position > 1
);

create unique index ingest_failures_open_unique on ingest_failures (publication_number, stage)
  where resolved_at is null and publication_number is not null;
create index ingest_failures_open_idx on ingest_failures (id desc) where resolved_at is null;
