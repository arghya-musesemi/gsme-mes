-- 003_planning_lifecycle.sql
-- Run failure fields, status constraint, persisted validation, and the
-- released-run flag (blueprint amendment A5).

alter table plan_run add column if not exists failure_code text;
alter table plan_run add column if not exists failure_message text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'plan_run_status_check'
  ) then
    alter table plan_run add constraint plan_run_status_check
      check (status in ('RUNNING','COMPLETE','NEEDS_REVIEW','FAILED'));
  end if;
end $$;

create table if not exists public.plan_validation (
  run_id bigint not null references public.plan_run(run_id) on delete cascade,
  check_no integer not null,
  check_name text not null,
  passed boolean not null,
  detail text not null,
  created_at timestamptz not null default now(),
  primary key (run_id, check_no),
  unique (run_id, check_name)
);

create index if not exists plan_validation_run_passed_idx on public.plan_validation (run_id, passed, check_no);

alter table plan_run add column if not exists released_at timestamptz;

create unique index if not exists plan_run_one_released
  on public.plan_run ((released_at is not null))
  where released_at is not null;
