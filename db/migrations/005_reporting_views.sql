-- 005_reporting_views.sql
-- v_mes_build_plan, v_mes_capacity_utilization, v_mes_plan_supply, v_mes_work_orders.
-- See §10.5 of the implementation blueprint.

create or replace view public.v_mes_build_plan as
select b.run_id, r.label as scenario, s.family_name as family, b.seq,
       b.product_name as product, b.process,
       b.work_week, b.week_start,
       b.start_qty as start_quantity, b.start_native, s.uom,
       b.out_qty as expected_output, b.req_qty as required_quantity,
       b.moq_adj as moq_adjustment,
       s.yield_frac * 100 as standard_yield_percent,
       s.cum_yield * 100 as cumulative_yield_percent,
       s.cycle_days, s.buffer_days, s.transit_days, s.lead_days,
       s.cum_lead_days as cumulative_lead_days_to_fg,
       b.available_date, b.available_week
from plan_build b
join plan_run r on r.run_id = b.run_id
join plan_stage_model s on s.run_id = b.run_id and s.product_id = b.product_id;

create or replace view public.v_mes_capacity_utilization as
select ca.run_id, r.label as scenario, ca.product_id, p.product_name, ca.process,
       ca.vendor_id, ca.vendor_name, ca.priority,
       ca.work_week, ca.week_start, ca.uom,
       ca.allocated_qty as allocated_quantity,
       ca.weekly_capacity,
       round(100 * ca.allocated_qty / nullif(ca.weekly_capacity, 0), 2) as utilization_percent,
       greatest(ca.weekly_capacity - ca.allocated_qty, 0) as idle_capacity,
       ca.unallocated_qty as unallocated_quantity,
       -- Vendor-line totals: every product row against one vendor+process
       -- repeats that vendor's weekly line capacity, so MAX (not SUM) avoids
       -- inflating the line by the number of families sharing it.
       sum(ca.allocated_qty) over (partition by ca.run_id, ca.vendor_id, ca.process, ca.week_start) as vendor_line_allocated,
       max(ca.weekly_capacity) over (partition by ca.run_id, ca.vendor_id, ca.process, ca.week_start) as vendor_line_capacity,
       round(100 * sum(ca.allocated_qty) over (partition by ca.run_id, ca.vendor_id, ca.process, ca.week_start)
             / nullif(max(ca.weekly_capacity) over (partition by ca.run_id, ca.vendor_id, ca.process, ca.week_start), 0), 2)
         as vendor_line_utilization_percent
from plan_capacity_allocation ca
join plan_run r on r.run_id = ca.run_id
join product p on p.id = ca.product_id;

create or replace view public.v_mes_plan_supply as
select run_id, 'WIP'::text as supply_type, lot_number as reference,
       product_id, current_stage as process, vendor_name,
       fg_equiv_qty as quantity, fg_available_date as available_date,
       fg_available_week as available_week
from plan_wip_flush
where included = true
union all
select run_id, 'NEW_BUILD'::text as supply_type,
       'BUILD-' || run_id || '-' || to_char(week_start, 'YYYY-MM-DD') as reference,
       product_id, process, null as vendor_name,
       out_qty as quantity, available_date, available_week
from plan_build
where process = 'FG';

create or replace view public.v_mes_work_orders as
with vendor_rows as (
    select ca.run_id, r.label as scenario, s.family_name as family, ca.process,
           ca.work_week, ca.week_start, ca.vendor_name, ca.priority,
           ca.allocated_qty as release_quantity, ca.uom,
           case when s.seq = 1 then ca.allocated_qty else null end as wafer_starts,
           case when s.seq = 1 then round(ca.allocated_qty * s.gross_die_per_wafer, 2)
                else ca.allocated_qty end as die_equivalent_quantity,
           ca.weekly_capacity, ca.unallocated_qty as unallocated_quantity
    from plan_capacity_allocation ca
    join plan_run r on r.run_id = ca.run_id
    join plan_stage_model s on s.run_id = ca.run_id and s.product_id = ca.product_id
    where ca.vendor_id is not null
),
process_rows as (
    select b.run_id, r.label as scenario, s.family_name as family, b.process,
           b.work_week, b.week_start, null::text as vendor_name, null::int as priority,
           b.start_native as release_quantity, s.uom,
           case when s.seq = 1 then b.start_native else null end as wafer_starts,
           case when s.seq = 1 then round(b.start_native * s.gross_die_per_wafer, 2)
                else b.start_native end as die_equivalent_quantity,
           null::numeric as weekly_capacity, 0::numeric as unallocated_quantity
    from plan_build b
    join plan_run r on r.run_id = b.run_id
    join plan_stage_model s on s.run_id = b.run_id and s.product_id = b.product_id
    where not exists (
        select 1 from plan_capacity_allocation ca
        where ca.run_id = b.run_id and ca.product_id = b.product_id and ca.week_start = b.week_start
          and ca.vendor_id is not null
    )
),
unallocated_rows as (
    select ca.run_id, r.label as scenario, s.family_name as family, ca.process,
           ca.work_week, ca.week_start, null::text as vendor_name, null::int as priority,
           0::numeric as release_quantity, ca.uom,
           null::numeric as wafer_starts, null::numeric as die_equivalent_quantity,
           null::numeric as weekly_capacity,
           max(ca.unallocated_qty) as unallocated_quantity
    from plan_capacity_allocation ca
    join plan_run r on r.run_id = ca.run_id
    join plan_stage_model s on s.run_id = ca.run_id and s.product_id = ca.product_id
    where ca.unallocated_qty > 0
    group by ca.run_id, r.label, s.family_name, ca.process, ca.work_week, ca.week_start, ca.uom
)
select * from vendor_rows
union all select * from process_rows
union all select * from unallocated_rows;
