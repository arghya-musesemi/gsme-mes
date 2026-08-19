-- 007_release_view.sql
-- Exposes released_at on v_summary so the app can distinguish the released
-- run from the merely-latest one (blueprint amendment A5).

create or replace view public.v_summary as
select r.run_id, r.label, r.plan_date, r.status,
       r.params->>'buffer_mode'                    as buffer_mode,
       r.params->>'alloc_mode'                     as alloc_mode,
       (r.params->>'capacity_mult')::numeric       as capacity_mult,
       (r.params->>'demand_mult')::numeric         as demand_mult,
       (r.metrics->>'families')::int               as families,
       (r.metrics->>'demand_lines')::int           as demand_lines,
       (r.metrics->>'demand_qty')::numeric         as demand_qty,
       (r.metrics->>'on_time_qty')::numeric        as on_time_qty,
       (r.metrics->>'on_time_pct')::numeric        as on_time_pct,
       (r.metrics->>'buffer_met_pct')::numeric     as buffer_met_pct,
       (r.metrics->>'late_qty')::numeric           as late_qty,
       (r.metrics->>'unmet_qty')::numeric          as unmet_qty,
       (r.metrics->>'max_days_late')::int          as max_days_late,
       (r.metrics->>'fab_starts_native')::numeric  as fab_starts_wafers,
       (r.metrics->>'pipeline_lead_days')::int     as pipeline_lead_days,
       (r.metrics->>'plan_lead_days')::int         as plan_lead_days,
       (r.metrics->>'cum_yield')::numeric          as cum_yield,
       (r.metrics->>'wip_flush_fg_equiv')::numeric as wip_flush_fg_equiv,
       (r.metrics->>'moq_uplift_qty')::numeric     as moq_uplift_qty,
       (r.metrics->>'peak_utilisation')::numeric   as peak_utilisation_pct,
       (r.metrics->>'unallocated_qty')::numeric    as unallocated_qty,
       (r.metrics->>'high_flags')::int             as high_flags,
       r.started_at, r.finished_at,
       round(extract(epoch from r.finished_at - r.started_at)::numeric, 3) as seconds,
       r.released_at
from plan_run r;
