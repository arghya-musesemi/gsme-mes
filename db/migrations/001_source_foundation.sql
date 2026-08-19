-- 001_source_foundation.sql
-- Dock-date rename+backfill, UUID defaults, required-field enforcement, check
-- constraints, family_code, and updated_at triggers on the six source tables.
-- See docs/superpowers/plans/2026-08-15-phoenix-mes-phase-1-implementation.md §10.1.

do $$
begin
  if exists (select 1 from information_schema.columns where table_name='demand' and column_name='requested__dock_date')
     and exists (select 1 from information_schema.columns where table_name='demand' and column_name='requested_dock_date') then
    raise exception 'both requested__dock_date and requested_dock_date exist; resolve manually before running 001';
  end if;
end $$;

alter table demand rename column requested__dock_date to requested_dock_date;

update demand set requested_dock_date = request_date where requested_dock_date is null;

do $$
declare v_bad int;
begin
  select count(*) into v_bad from demand
   where product_id is null or quantity_requested is null or quantity_requested <= 0 or requested_dock_date is null;
  if v_bad > 0 then
    raise exception '001 preflight failed: % demand rows have null product_id/quantity/dock_date', v_bad;
  end if;
end $$;

-- UUID defaults -------------------------------------------------------------
alter table demand alter column id set default gen_random_uuid();
alter table lot_table alter column id set default gen_random_uuid();
alter table product alter column id set default gen_random_uuid();
alter table product_flow alter column id set default gen_random_uuid();
alter table vendor alter column id set default gen_random_uuid();
alter table vendor_product alter column id set default gen_random_uuid();

-- Backfill safe nulls before adding NOT NULL ---------------------------------
update lot_table set is_hold = false where is_hold is null;
update lot_table set current_quantity = 0 where current_quantity is null;
update lot_table set start_quantity = coalesce(current_quantity, 0) where start_quantity is null;

-- Required business columns --------------------------------------------------
alter table demand
  alter column product_id set not null,
  alter column quantity_requested set not null,
  alter column requested_dock_date set not null;

alter table lot_table
  alter column product_id set not null,
  alter column current_quantity set not null,
  alter column start_quantity set not null,
  alter column is_hold set not null;

do $$
declare v_bad int;
begin
  select count(*) into v_bad from product
   where product_name is null or gross_die_per_wafer is null or cycle_time is null
      or buffer_qty is null or process is null or transit_time is null or moq is null
      or std_yield is null or is_inventory is null;
  if v_bad > 0 then
    raise notice '001: % product rows have nullable business columns still null; leaving them nullable', v_bad;
  end if;
end $$;

alter table product alter column product_name set not null;
alter table product alter column process set not null;

alter table vendor alter column name set not null;

alter table vendor_product
  alter column vendor_id set not null,
  alter column product_id set not null,
  alter column capacity set not null,
  alter column allocation set not null,
  alter column priority set not null;

alter table product_flow alter column product_id set not null;

-- Check constraints -----------------------------------------------------------
alter table demand add constraint demand_quantity_positive check (quantity_requested > 0);
alter table lot_table add constraint lot_current_quantity_nonnegative check (current_quantity >= 0);
alter table lot_table add constraint lot_start_quantity_nonnegative check (start_quantity >= 0);
alter table lot_table add constraint lot_current_not_above_start check (current_quantity <= start_quantity);
alter table product add constraint product_gross_die_nonnegative check (gross_die_per_wafer is null or gross_die_per_wafer >= 0);
alter table product add constraint product_cycle_nonnegative check (cycle_time is null or cycle_time >= 0);
alter table product add constraint product_buffer_nonnegative check (buffer_qty is null or buffer_qty >= 0);
alter table product add constraint product_transit_nonnegative check (transit_time is null or transit_time >= 0);
alter table product add constraint product_moq_nonnegative check (moq is null or moq >= 0);
alter table product add constraint product_yield_percent_range check (std_yield is null or (std_yield >= 0 and std_yield <= 100));
alter table vendor_product add constraint vendor_product_capacity_nonnegative check (capacity >= 0);
alter table vendor_product add constraint vendor_product_allocation_nonnegative check (allocation >= 0);
alter table vendor_product add constraint vendor_product_priority_nonnegative check (priority >= 0);

-- Uniqueness -------------------------------------------------------------------
alter table vendor_product add constraint vendor_product_vendor_product_unique unique (vendor_id, product_id);
alter table product_flow add constraint product_flow_child_unique unique (product_id);

-- updated_at maintenance --------------------------------------------------------
create or replace function public.set_updated_at() returns trigger as $fn$
begin
  new.updated_at := now();
  return new;
end;
$fn$ language plpgsql;

drop trigger if exists trg_demand_updated_at on demand;
create trigger trg_demand_updated_at before update on demand
  for each row execute function public.set_updated_at();

drop trigger if exists trg_lot_updated_at on lot_table;
create trigger trg_lot_updated_at before update on lot_table
  for each row execute function public.set_updated_at();

drop trigger if exists trg_product_updated_at on product;
create trigger trg_product_updated_at before update on product
  for each row execute function public.set_updated_at();

drop trigger if exists trg_product_flow_updated_at on product_flow;
create trigger trg_product_flow_updated_at before update on product_flow
  for each row execute function public.set_updated_at();

drop trigger if exists trg_vendor_updated_at on vendor;
create trigger trg_vendor_updated_at before update on vendor
  for each row execute function public.set_updated_at();

drop trigger if exists trg_vendor_product_updated_at on vendor_product;
create trigger trg_vendor_product_updated_at before update on vendor_product
  for each row execute function public.set_updated_at();

do $$
begin
  if exists (select 1 from information_schema.columns where table_name='service_type' and column_name='updated_at') then
    execute 'drop trigger if exists trg_service_type_updated_at on service_type';
    execute 'create trigger trg_service_type_updated_at before update on service_type for each row execute function public.set_updated_at()';
  end if;
  if exists (select 1 from information_schema.columns where table_name='vendor_service_type' and column_name='updated_at') then
    execute 'drop trigger if exists trg_vendor_service_type_updated_at on vendor_service_type';
    execute 'create trigger trg_vendor_service_type_updated_at before update on vendor_service_type for each row execute function public.set_updated_at()';
  end if;
end $$;

-- family_code -------------------------------------------------------------------
-- A product row is a (family, stage) pair. The convention is <CODE>-<STAGE>
-- for stage rows, with the finished-good row carrying the family's own name
-- (so the code can't be recovered from the name — it must be stored). Backfill
-- from the existing naming convention: prefix before the first hyphen for
-- stage rows; for FG rows, derive from the flow's upstream FAB row's code.
alter table product add column if not exists family_code text;

update product p
   set family_code = split_part(p.product_name, '-', 1)
 where p.family_code is null and p.product_name like '%-%';

-- FG rows (Phoenix, Apollo, ...) carry no hyphen; derive their family_code by
-- walking product_flow down to the FAB root and reusing that root's code.
with recursive walk as (
  select id as fg_id, id as cur_id, 0 as depth from product where family_code is null
  union all
  select w.fg_id, pf.parent_product_id, w.depth + 1
  from walk w
  join product_flow pf on pf.product_id = w.cur_id
  where pf.parent_product_id is not null and w.depth < 20
),
roots as (
  select w.fg_id, w.cur_id as root_id
  from walk w
  left join product_flow pf on pf.product_id = w.cur_id
  where pf.parent_product_id is null
)
update product p
   set family_code = split_part(r.root_product_name, '-', 1)
  from (
    select roots.fg_id, rp.product_name as root_product_name
    from roots join product rp on rp.id = roots.root_id
  ) r
 where p.id = r.fg_id and p.family_code is null;

-- Known naming drift: PHY-FT should be PH-FT (family code PH). Correct the
-- stage row's name; historical plan_stage_model snapshots keep the old
-- spelling for run 1, which is the correct audit behavior.
update product set product_name = 'PH-FT', family_code = 'PH'
 where product_name = 'PHY-FT';

do $$
declare v_missing int;
begin
  select count(*) into v_missing from product where family_code is null;
  if v_missing > 0 then
    raise exception '001: % product rows could not be assigned a family_code automatically; assign manually before continuing', v_missing;
  end if;
end $$;

alter table product alter column family_code set not null;
alter table product add constraint product_family_stage_unique unique (family_code, process);
