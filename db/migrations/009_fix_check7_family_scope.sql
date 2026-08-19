-- 009_fix_check7_family_scope.sql
-- validate_run check 7 compared a run's planned demand total against the
-- WHOLE demand table, not the families the run actually selected. With a
-- second family's demand rows present (Apollo, from the seeded fixture),
-- every family-scoped run fails check 7 -- caught by the integration suite
-- (tests/integration/planner.integration.test.ts) on its first execution
-- against gsme_mes_local. Scopes the comparison to plan_stage_model for
-- this run instead.

CREATE OR REPLACE FUNCTION public.validate_run(p_run_id bigint)
 RETURNS TABLE(check_no integer, check_name text, passed boolean, detail text)
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE
    v_plan date;
    v_mode text;
    v_dmult numeric;
BEGIN
    SELECT plan_date, params->>'buffer_mode', COALESCE((params->>'demand_mult')::numeric, 1)
      INTO v_plan, v_mode, v_dmult
    FROM public.plan_run WHERE run_id = p_run_id;

    IF v_plan IS NULL THEN
        RETURN QUERY SELECT 0, 'run exists', false, 'no such run_id'; RETURN;
    END IF;

    -- 1 ------------------------------------------------------------
    RETURN QUERY
    SELECT 1, 'Every family flows FAB -> FG with contiguous stage numbers',
           NOT EXISTS (
             SELECT 1 FROM (
               SELECT family_id, MIN(seq) mn, MAX(seq) mx, COUNT(*) n,
                      COUNT(*) FILTER (WHERE rseq = 0) fg,
                      COUNT(DISTINCT product_id) dp
               FROM public.plan_stage_model WHERE run_id = p_run_id GROUP BY family_id) x
             WHERE mn <> 1 OR mx <> n OR fg <> 1 OR dp <> n),
           (SELECT string_agg(f, ' | ') FROM (
              SELECT string_agg(process, ' > ' ORDER BY seq) f
              FROM public.plan_stage_model WHERE run_id = p_run_id GROUP BY family_id) y);

    -- 2 ------------------------------------------------------------
    RETURN QUERY
    SELECT 2, 'Inventory stages carry no yield loss and no cycle time',
           NOT EXISTS (SELECT 1 FROM public.plan_stage_model
                       WHERE run_id = p_run_id AND is_inventory
                         AND (yield_frac <> 1 OR cycle_days <> 0)),
           'project rule';

    -- 3 ------------------------------------------------------------
    RETURN QUERY
    SELECT 3, 'Stage lead time = cycle + transit (+ buffer only in lead_time mode), and the roll-ups agree',
           NOT EXISTS (SELECT 1 FROM public.plan_stage_model
                       WHERE run_id = p_run_id
                         AND lead_days <> cycle_days + transit_days
                             + CASE WHEN v_mode = 'lead_time' THEN buffer_src ELSE 0 END)
       AND NOT EXISTS (
             SELECT 1 FROM public.plan_stage_model a WHERE a.run_id = p_run_id AND (
                 a.cum_lead_days <> (SELECT SUM(b.lead_days) FROM public.plan_stage_model b
                                     WHERE b.run_id = a.run_id AND b.family_id = a.family_id
                                       AND b.rseq <= a.rseq)
              OR a.cum_buffer_days <> (SELECT SUM(b.buffer_days) FROM public.plan_stage_model b
                                     WHERE b.run_id = a.run_id AND b.family_id = a.family_id
                                       AND b.rseq <= a.rseq)
              OR abs(a.cum_yield - (SELECT EXP(SUM(LN(b.yield_frac))) FROM public.plan_stage_model b
                                     WHERE b.run_id = a.run_id AND b.family_id = a.family_id
                                       AND b.rseq <= a.rseq)) > 0.000000001)),
           'mode ' || v_mode || '; longest chain '
             || (SELECT MAX(cum_lead_days + cum_buffer_days) FROM public.plan_stage_model
                 WHERE run_id = p_run_id) || ' planning days';

    -- 4 ------------------------------------------------------------
    RETURN QUERY
    SELECT 4, 'Buffer is applied as days of forward demand cover, not lead time',
           NOT EXISTS (
             SELECT 1 FROM public.plan_demand_summary ds
             JOIN public.plan_stage_model s ON s.run_id = ds.run_id AND s.family_id = ds.family_id AND s.rseq = 0
             WHERE ds.run_id = p_run_id
               AND ds.buffered_due <> ds.request_date - s.buffer_days),
           'buffered_due = request_date - FG buffer days';

    -- 5 : the stock-target reading and the date-shift reading agree.
    --     target(t) = cumulative demand through t+b, differenced, must
    --     equal demand shifted back by b. Recomputed from public.demand.
    RETURN QUERY
    WITH b AS (SELECT DISTINCT family_id, buffer_days FROM public.plan_stage_model
               WHERE run_id = p_run_id AND rseq = 0),
    d AS (SELECT ds.family_id, ds.request_date, SUM(ds.demand_qty) q
          FROM public.plan_demand_summary ds WHERE ds.run_id = p_run_id GROUP BY 1,2),
    shifted AS (SELECT d.family_id, d.request_date - b.buffer_days AS due, d.q
                FROM d JOIN b ON b.family_id = d.family_id),
    target AS (SELECT d.family_id, d.request_date - b.buffer_days AS due,
                      (SELECT SUM(x.q) FROM d x
                        WHERE x.family_id = d.family_id
                          AND x.request_date <= d.request_date) AS cum
               FROM d JOIN b ON b.family_id = d.family_id),
    diffed AS (SELECT family_id, due,
                      cum - COALESCE(LAG(cum) OVER (PARTITION BY family_id ORDER BY due), 0) AS q
               FROM target)
    SELECT 5, 'Differencing the buffer stock target equals pulling the due date in by buffer_days',
           NOT EXISTS (SELECT 1 FROM shifted s FULL JOIN diffed t
                       ON t.family_id = s.family_id AND t.due = s.due
                       WHERE abs(COALESCE(s.q,0) - COALESCE(t.q,0)) > 0.01),
           'stock target vs date shift';

    -- 6 ------------------------------------------------------------
    RETURN QUERY
    SELECT 6, 'Every demand line fully accounted for (on time + late + unmet = demand)',
           NOT EXISTS (SELECT 1 FROM public.plan_demand_summary
                       WHERE run_id = p_run_id
                         AND abs(demand_qty - on_time_qty - late_qty - unmet_qty) > 0.02),
           (SELECT COUNT(*)::text || ' lines' FROM public.plan_demand_summary WHERE run_id = p_run_id);

    -- 7 ------------------------------------------------------------
    -- Scoped to the families this run actually planned (plan_stage_model),
    -- not the whole demand table. The unscoped comparison only worked while
    -- exactly one family existed; with a second family's demand present it
    -- fails every family-scoped run, including single-family ones, because
    -- it compares against demand rows this run never touched. Fixed 2026-08-16
    -- (migration 009) after the integration suite caught it on first run.
    RETURN QUERY
    SELECT 7, 'Planned demand total equals the demand table times demand_mult',
           abs(COALESCE((SELECT SUM(demand_qty) FROM public.plan_demand_summary WHERE run_id = p_run_id), 0)
             - COALESCE((SELECT SUM(round(quantity_requested * v_dmult, 6)) FROM public.demand
                         WHERE quantity_requested * v_dmult > 0
                           AND product_id IN (SELECT product_id FROM public.plan_stage_model WHERE run_id = p_run_id)),
                        0)) < 0.02,
           'source vs plan, scoped to this run''s selected families';

    -- 8 ------------------------------------------------------------
    RETURN QUERY
    SELECT 8, 'No demand line is over-supplied',
           NOT EXISTS (SELECT 1 FROM public.plan_demand_peg
                       WHERE run_id = p_run_id
                       GROUP BY demand_id, demand_qty
                       HAVING SUM(qty) > MAX(demand_qty) + 0.02),
           'peg total <= demand';

    -- 9 ------------------------------------------------------------
    RETURN QUERY
    WITH p AS (SELECT product_id, week_start, SUM(qty) q FROM public.plan_peg
               WHERE run_id = p_run_id GROUP BY 1,2)
    SELECT 9, 'Per-stage pegs sum to the build plan in every stage-week',
           NOT EXISTS (SELECT 1 FROM public.plan_build b
                       FULL JOIN p ON p.product_id = b.product_id AND p.week_start = b.week_start
                       WHERE b.run_id = p_run_id
                         AND abs(COALESCE(b.start_qty,0) - COALESCE(p.q,0)) > 0.02),
           'includes the MOQ-uplift peg';

    -- 10 -----------------------------------------------------------
    RETURN QUERY
    WITH s AS (SELECT * FROM public.plan_stage_model WHERE run_id = p_run_id),
    pg AS (SELECT p.product_id, p.demand_id, SUM(p.qty) q FROM public.plan_peg p
           WHERE p.run_id = p_run_id AND p.demand_id IS NOT NULL GROUP BY 1,2),
    fgq AS (SELECT s.family_id, pg.demand_id, pg.q
            FROM pg JOIN s ON s.product_id = pg.product_id AND s.rseq = 0)
    SELECT 10, 'Each demand line''s peg at every stage times cumulative yield equals its FG quantity',
           NOT EXISTS (
             SELECT 1 FROM pg
             JOIN s   ON s.product_id = pg.product_id
             JOIN fgq ON fgq.family_id = s.family_id AND fgq.demand_id = pg.demand_id
             WHERE abs(pg.q * s.cum_yield - fgq.q) > GREATEST(fgq.q * 0.0001, 0.05)),
           'exact peg conservation through yield';

    -- 11 -----------------------------------------------------------
    RETURN QUERY
    WITH s AS (SELECT * FROM public.plan_stage_model WHERE run_id = p_run_id),
    q AS (SELECT product_id, SUM(start_qty) qty FROM public.plan_build
          WHERE run_id = p_run_id GROUP BY 1),
    j AS (SELECT s.family_id, s.seq, s.process, COALESCE(q.qty,0) * s.yield_frac AS out_qty,
                 (SELECT COALESCE(q2.qty,0) FROM s s2 LEFT JOIN q q2 ON q2.product_id = s2.product_id
                   WHERE s2.family_id = s.family_id AND s2.seq = s.seq + 1) AS next_in
          FROM s LEFT JOIN q ON q.product_id = s.product_id)
    SELECT 11, 'Each stage delivers at least what the next stage starts (excess = MOQ uplift held as stock)',
           NOT EXISTS (SELECT 1 FROM j WHERE next_in IS NOT NULL AND out_qty < next_in - 1),
           COALESCE((SELECT string_agg(process || ': out ' || round(out_qty) || ' vs next-in '
                                       || round(next_in), '; ' ORDER BY seq)
                     FROM j WHERE next_in IS NOT NULL AND abs(out_qty - next_in) > 1),
                    'every stage balances exactly');

    -- 12 -----------------------------------------------------------
    RETURN QUERY
    WITH fabq AS (SELECT s.family_id, SUM(b.start_qty) * MIN(s.cum_yield) AS fg_equiv
                  FROM public.plan_build b JOIN public.plan_stage_model s
                    ON s.run_id = b.run_id AND s.product_id = b.product_id
                  WHERE b.run_id = p_run_id AND s.seq = 1 GROUP BY s.family_id),
    fgq AS (SELECT s.family_id, SUM(b.start_qty) AS fg
            FROM public.plan_build b JOIN public.plan_stage_model s
              ON s.run_id = b.run_id AND s.product_id = b.product_id
            WHERE b.run_id = p_run_id AND s.rseq = 0 GROUP BY s.family_id)
    SELECT 12, 'FG output never exceeds FAB starts times cumulative yield',
           NOT EXISTS (SELECT 1 FROM fabq f JOIN fgq g USING (family_id)
                       WHERE g.fg > f.fg_equiv + 1),
           COALESCE((SELECT string_agg(round(g.fg) || ' of ' || round(f.fg_equiv), '; ')
                     FROM fabq f JOIN fgq g USING (family_id)), 'no build');

    -- 13 -----------------------------------------------------------
    RETURN QUERY
    SELECT 13, 'Every weekly start is a whole multiple of that stage''s MOQ',
           NOT EXISTS (SELECT 1 FROM public.plan_build b
                       JOIN public.plan_stage_model s ON s.run_id = b.run_id AND s.product_id = b.product_id
                       WHERE b.run_id = p_run_id AND s.moq > 0
                         AND abs(b.start_qty - round(b.start_qty / s.moq) * s.moq) > 0.02),
           COALESCE((SELECT string_agg(DISTINCT s.process || ' MOQ ' || s.moq, ', ')
                     FROM public.plan_stage_model s WHERE s.run_id = p_run_id AND s.moq > 0), 'no MOQ');

    -- 14 -----------------------------------------------------------
    RETURN QUERY
    SELECT 14, 'FAB starts are whole wafers',
           NOT EXISTS (SELECT 1 FROM public.plan_build
                       WHERE run_id = p_run_id AND seq = 1
                         AND abs(start_native - round(start_native)) > 0.001),
           'die / gross_die_per_wafer';

    -- 15 -----------------------------------------------------------
    RETURN QUERY
    WITH s AS (SELECT * FROM public.plan_stage_model WHERE run_id = p_run_id),
    pairs AS (SELECT a.product_id up_id, a.lead_days, a.yield_frac, b.product_id dn_id
              FROM s a JOIN s b ON b.family_id = a.family_id AND b.seq = a.seq + 1),
    landing AS (SELECT p.dn_id product_id, public.week_monday(b.week_start + p.lead_days) week_start,
                       SUM(b.start_qty * p.yield_frac) avail
                FROM public.plan_build b JOIN pairs p ON p.up_id = b.product_id
                WHERE b.run_id = p_run_id GROUP BY 1,2),
    consume AS (SELECT product_id, week_start, SUM(start_qty) used
                FROM public.plan_build WHERE run_id = p_run_id GROUP BY 1,2),
    wks AS (SELECT product_id, week_start FROM landing
            UNION SELECT product_id, week_start FROM consume),
    cum AS (SELECT w.product_id, w.week_start,
                   SUM(COALESCE(l.avail,0)) OVER (PARTITION BY w.product_id ORDER BY w.week_start) ca,
                   SUM(COALESCE(c.used,0))  OVER (PARTITION BY w.product_id ORDER BY w.week_start) cu
            FROM wks w
            LEFT JOIN landing l ON l.product_id = w.product_id AND l.week_start = w.week_start
            LEFT JOIN consume c ON c.product_id = w.product_id AND c.week_start = w.week_start
            WHERE w.product_id IN (SELECT dn_id FROM pairs))
    SELECT 15, 'No stage consumes material before the upstream stage delivers it',
           NOT EXISTS (SELECT 1 FROM cum WHERE cu > ca + 1),
           'cumulative availability, every stage-week';

    -- 16 -----------------------------------------------------------
    RETURN QUERY
    WITH cap AS (SELECT product_id, SUM(weekly_capacity) cap
                 FROM (SELECT DISTINCT product_id, vendor_id, weekly_capacity
                       FROM public.plan_capacity_allocation
                       WHERE run_id = p_run_id AND vendor_id IS NOT NULL) x
                 GROUP BY 1),
    exempt AS (SELECT DISTINCT s.product_id FROM public.plan_message m
               JOIN public.plan_stage_model s ON s.run_id = m.run_id AND m.detail LIKE s.process || ':%'
               WHERE m.run_id = p_run_id AND m.issue LIKE 'MOQ is larger than one week%')
    SELECT 16, 'No process exceeds its total weekly capacity',
           NOT EXISTS (SELECT 1 FROM public.plan_build b JOIN cap c ON c.product_id = b.product_id
                       WHERE b.run_id = p_run_id AND b.start_native > c.cap + 0.01
                         AND b.product_id NOT IN (SELECT product_id FROM exempt)),
           COALESCE((SELECT string_agg(b.process || ' ' || b.work_week || ': '
                                       || round(b.start_native) || ' > ' || round(c.cap), '; ')
                     FROM public.plan_build b JOIN cap c ON c.product_id = b.product_id
                     WHERE b.run_id = p_run_id AND b.start_native > c.cap + 0.01
                       AND b.product_id NOT IN (SELECT product_id FROM exempt)),
                    'all weeks within capacity');

    -- 17 -----------------------------------------------------------
    RETURN QUERY
    SELECT 17, 'No vendor is loaded above its own weekly capacity',
           NOT EXISTS (SELECT 1 FROM public.plan_capacity_allocation
                       WHERE run_id = p_run_id AND vendor_id IS NOT NULL
                         AND allocated_qty > weekly_capacity + 0.01),
           'per vendor per week';

    -- 18 -----------------------------------------------------------
    RETURN QUERY
    WITH need AS (SELECT b.product_id, b.week_start, b.start_native
                  FROM public.plan_build b WHERE b.run_id = p_run_id
                    AND EXISTS (SELECT 1 FROM public.plan_capacity_allocation c
                                WHERE c.run_id = p_run_id AND c.product_id = b.product_id)),
    got AS (SELECT product_id, week_start, SUM(allocated_qty + unallocated_qty) alloc
            FROM public.plan_capacity_allocation WHERE run_id = p_run_id GROUP BY 1,2)
    SELECT 18, 'Vendor allocation totals match the build plan week by week',
           NOT EXISTS (SELECT 1 FROM need n JOIN got g
                       ON g.product_id = n.product_id AND g.week_start = n.week_start
                       WHERE abs(n.start_native - g.alloc) > 0.05),
           'allocated + unallocated = planned starts';

    -- 19 -----------------------------------------------------------
    RETURN QUERY
    WITH a AS (SELECT product_id, week_start, allocated_qty, weekly_capacity,
                      LEAD(allocated_qty) OVER (PARTITION BY product_id, week_start
                           ORDER BY priority, weekly_capacity DESC, vendor_name) nxt
               FROM public.plan_capacity_allocation
               WHERE run_id = p_run_id AND vendor_id IS NOT NULL)
    SELECT 19, 'A lower-priority vendor is used only once the higher-priority one is full',
           NOT EXISTS (SELECT 1 FROM a WHERE nxt > 0.01 AND allocated_qty < weekly_capacity - 0.01),
           'priority order';

    -- 20 -----------------------------------------------------------
    RETURN QUERY
    SELECT 20, 'Nothing is scheduled to start before the plan week',
           NOT EXISTS (SELECT 1 FROM public.plan_build
                       WHERE run_id = p_run_id AND week_start < public.week_monday(v_plan)),
           'plan date ' || v_plan;

    -- 21 -----------------------------------------------------------
    RETURN QUERY
    SELECT 21, 'ON TIME / LATE / SHORT statuses agree with the dates',
           NOT EXISTS (SELECT 1 FROM public.plan_demand_peg
                       WHERE run_id = p_run_id
                         AND ((status = 'LATE'    AND available_date <= request_date)
                           OR (status = 'ON TIME' AND available_date >  request_date)
                           OR (status = 'SHORT'   AND available_date IS NOT NULL))),
           'status consistency';

    -- 22 -----------------------------------------------------------
    RETURN QUERY
    WITH a AS (SELECT product_id, week_start, SUM(allocated_qty) q
               FROM public.plan_capacity_allocation WHERE run_id = p_run_id GROUP BY 1,2),
         d AS (SELECT product_id, week_start, SUM(qty) q,
                      SUM(qty) FILTER (WHERE demand_id IS NOT NULL) qd
               FROM public.plan_capacity_demand WHERE run_id = p_run_id GROUP BY 1,2)
    SELECT 22, 'Capacity tagged to demand never exceeds the capacity allocated',
           NOT EXISTS (SELECT 1 FROM a JOIN d USING (product_id, week_start)
                       WHERE d.q > a.q + GREATEST(a.q * 0.0001, 0.5)),
           COALESCE((SELECT round(100 * (1 - SUM(d.qd) / NULLIF(SUM(a.q), 0)), 3)::text
                     || '% of allocated capacity is MOQ uplift, tagged to no demand line'
                     FROM a JOIN d USING (product_id, week_start)), 'no allocation');

    -- 23 -----------------------------------------------------------
    RETURN QUERY
    SELECT 23, 'Every lot in lot_table appears in the WIP flush',
           (SELECT COUNT(*) FROM public.plan_wip_flush WHERE run_id = p_run_id)
         = (SELECT COUNT(*) FROM public.lot_table l
            WHERE EXISTS (SELECT 1 FROM public.plan_stage_model s
                          WHERE s.run_id = p_run_id AND s.product_id = l.product_id)),
           (SELECT COUNT(*) FILTER (WHERE included)::text || ' included of '
                 || COUNT(*)::text || ' lots'
            FROM public.plan_wip_flush WHERE run_id = p_run_id);

    -- 24 -----------------------------------------------------------
    RETURN QUERY
    SELECT 24, 'FG on-hand lots flush 1:1, with no yield loss and no added lead time',
           NOT EXISTS (SELECT 1 FROM public.plan_wip_flush w
                       JOIN public.plan_stage_model s ON s.run_id = w.run_id AND s.product_id = w.product_id
                       WHERE w.run_id = p_run_id AND s.rseq = 0 AND w.included
                         AND (abs(w.fg_equiv_qty - w.qty_native) > 0.5
                              OR w.fg_available_date <> GREATEST(
                                   COALESCE(w.commit_date, w.start_date, v_plan), v_plan))),
           'inventory stage; a lot committed in the future becomes available then, not now';

    -- 25 -----------------------------------------------------------
    RETURN QUERY
    WITH b AS (SELECT COALESCE(SUM(start_qty),0) q FROM public.plan_build
               WHERE run_id = p_run_id),
         p AS (SELECT COALESCE(SUM(qty) FILTER (WHERE demand_id IS NOT NULL),0) pegged,
                      COALESCE(SUM(qty) FILTER (WHERE demand_id IS NULL),0) uplift
               FROM public.plan_peg WHERE run_id = p_run_id)
    SELECT 25, 'MOQ uplift accounts for exactly the build that is not pegged to demand',
           abs(b.q - p.pegged - p.uplift) < 0.05,
           round(p.uplift) || ' die of ' || round(b.q) || ' unpegged'
    FROM b, p;
END;
$function$;
