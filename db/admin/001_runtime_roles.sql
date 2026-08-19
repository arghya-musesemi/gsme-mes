-- db/admin/001_runtime_roles.sql
-- Administrator-run release artifact. Not an automatic migration.
-- Creates the two NOLOGIN group roles; the operator creates a LOGIN role
-- outside source control and grants mes_app_runtime to it, then sets its
-- password through an approved secret channel. See §10.7.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'mes_app_runtime') then
    create role mes_app_runtime nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'mes_planner_owner') then
    create role mes_planner_owner nologin;
  end if;
end $$;

grant usage on schema public to mes_app_runtime;

-- CRUD on the eight approved source/configuration tables.
grant select, insert, update, delete on
  demand, lot_table, product, product_flow, vendor, vendor_product,
  service_type, vendor_service_type
to mes_app_runtime;

-- Sequence usage for inserts (most PKs are UUID with gen_random_uuid()
-- defaults, but grant defensively for any serial/bigserial columns).
do $$
declare r record;
begin
  for r in select sequence_name from information_schema.sequences where sequence_schema = 'public' loop
    execute format('grant usage, select on sequence public.%I to mes_app_runtime', r.sequence_name);
  end loop;
end $$;

-- Read plan runs, validations, messages, and every report view.
grant select on
  plan_run, plan_validation, plan_message,
  plan_stage_model, plan_wip_flush, plan_build, plan_peg,
  plan_capacity_allocation, plan_capacity_demand,
  plan_demand_peg, plan_demand_summary, plan_schedule_move
to mes_app_runtime;

do $$
declare r record;
begin
  for r in select viewname from pg_views where schemaname = 'public' loop
    execute format('grant select on public.%I to mes_app_runtime', r.viewname);
  end loop;
end $$;

-- Execute only the public wrapper. No insert/update/delete on generated plan
-- tables, no execute on the core or any legacy overload (already revoked
-- from PUBLIC in migration 004; this grant does not add it back for
-- mes_app_runtime beyond execute_mes_plan).
revoke all on procedure public.execute_mes_plan(
  bigint, text, date, uuid[], integer, text, text, numeric, numeric
) from public;
grant execute on procedure public.execute_mes_plan(
  bigint, text, date, uuid[], integer, text, text, numeric, numeric
) to mes_app_runtime;

-- mes_planner_owner: only the reads and generated-output writes the core needs.
grant usage on schema public to mes_planner_owner;
grant select on
  demand, lot_table, product, product_flow, vendor, vendor_product,
  service_type, vendor_service_type, plan_run
to mes_planner_owner;
grant insert, update on
  plan_stage_model, plan_wip_flush, plan_build, plan_peg,
  plan_capacity_allocation, plan_capacity_demand,
  plan_demand_peg, plan_demand_summary, plan_schedule_move,
  plan_message, plan_validation, plan_run
to mes_planner_owner;

alter procedure public.generate_build_plan_core(
  bigint, date, text, text, numeric, numeric, jsonb, integer, uuid[]
) owner to mes_planner_owner;

-- Public execution privileges are revoked from every planning routine.
revoke all on procedure public.generate_build_plan_core(
  bigint, date, text, text, numeric, numeric, jsonb, integer, uuid[]
) from public;

-- Future report views default to non-public.
alter default privileges in schema public revoke select on tables from public;
