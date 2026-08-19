-- 004_planner_consolidation.sql
-- Consolidates the validated 12-input planner into a private core
-- (generate_build_plan_core) plus one public, stable wrapper
-- (execute_mes_plan). Drops the two incompatible legacy overloads and the
-- original 12-arg entry point (its body is preserved, renamed, and amended
-- below). See docs/superpowers/plans/2026-08-15-phoenix-mes-phase-1-implementation.md §10.4.

drop procedure if exists public.generate_build_plan(bigint,text,date,text,text,numeric,numeric,jsonb,integer);
drop procedure if exists public.generate_build_plan(uuid,text,text,text,numeric,numeric,boolean,boolean,date);
drop procedure if exists public.generate_build_plan(bigint,text,date,text,text,numeric,numeric,jsonb,boolean,boolean,integer,uuid[]);

-- ---------------------------------------------------------------------------
-- generate_build_plan_core: the validated calculation, amended per items 2-12.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE public.generate_build_plan_core(
    IN    p_run_id        bigint,
    IN    p_plan_date     date,
    IN    p_buffer_mode   text,
    IN    p_alloc_mode    text,
    IN    p_capacity_mult numeric,
    IN    p_demand_mult   numeric,
    IN    p_extra_capacity jsonb,
    IN    p_horizon_weeks integer,
    IN    p_families      uuid[]
)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    EPS       CONSTANT numeric := 0.000001;
    v_plan_wk date;
    v_maxr    integer;
    v_maxseq  integer;
    v_r       integer;
    v_seq     integer;
    st        record;   -- stage being pushed in phase B
    r         record;   -- generic
    v_moq     numeric;
    v_capnat  numeric;  -- native units / week
    v_capdie  numeric;  -- die / week
    v_pool    numeric;
    v_descum  numeric;
    v_startcum numeric;
    v_destot  numeric;
    v_arr     numeric;
    v_des     numeric;
    v_want    numeric;
    v_take    numeric;
    v_minwk   date;
    v_maxwk   date;
    v_lastwk  date;
    v_nlots   integer;
BEGIN
    SET LOCAL client_min_messages = warning;

    IF p_buffer_mode NOT IN ('fg_stock','all_stage','lead_time','none') THEN
        RAISE EXCEPTION 'p_buffer_mode must be fg_stock, all_stage, lead_time or none; got %', p_buffer_mode;
    END IF;
    IF p_alloc_mode NOT IN ('percent','split','absolute') THEN
        RAISE EXCEPTION 'p_alloc_mode must be percent, split or absolute; got %', p_alloc_mode;
    END IF;
    IF p_horizon_weeks < 1 THEN
        RAISE EXCEPTION 'p_horizon_weeks must be positive';
    END IF;

    ------------------------------------------------------------------
    -- 0  require an existing RUNNING run header (execute_mes_plan creates it)
    ------------------------------------------------------------------
    PERFORM 1 FROM public.plan_run WHERE run_id = p_run_id AND status = 'RUNNING' FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'generate_build_plan_core requires an existing RUNNING plan_run row (run_id %)', p_run_id;
    END IF;

    v_plan_wk := public.week_monday(p_plan_date);

    ------------------------------------------------------------------
    -- 1  stage model: one chain per FG root, walked up parent_product_id
    ------------------------------------------------------------------
    DROP TABLE IF EXISTS t_stage;
    CREATE TEMP TABLE t_stage (
        family_id uuid, family_name text, seq integer, rseq integer, n_stages integer,
        product_id uuid PRIMARY KEY, process text, product_name text, is_inventory boolean,
        cycle_days integer, transit_days integer, lead_days integer,
        buffer_days integer, buffer_src integer,
        yield_frac numeric, moq numeric, moq_src numeric,
        gdpw numeric, cap_div numeric, uom text,
        cum_lead_days integer, cum_buffer_days integer, cum_yield numeric,
        ds_lead_days integer, ds_yield numeric
    );

    WITH RECURSIVE walk AS (
        SELECT f.product_id AS family_id, f.product_id, 0 AS rseq
        FROM public.fg_products() f
        WHERE p_families IS NULL OR f.product_id = ANY(p_families)
        UNION ALL
        SELECT w.family_id, pf.parent_product_id, w.rseq + 1
        FROM walk w
        JOIN public.product_flow pf ON pf.product_id = w.product_id
        WHERE pf.parent_product_id IS NOT NULL
          AND w.rseq < 100                                  -- cycle guard
    ),
    n AS (SELECT family_id, MAX(rseq) + 1 AS n_stages FROM walk GROUP BY family_id),
    a AS (
        SELECT w.family_id, n.n_stages, n.n_stages - w.rseq AS seq, w.rseq, w.product_id,
               p.process, p.product_name, p.is_inventory,
               CASE WHEN p.is_inventory THEN 0 ELSE p.cycle_time END AS cycle_days,
               p.transit_time AS transit_days,
               p.buffer_qty   AS buffer_src,
               CASE
                   WHEN p_buffer_mode = 'none'      THEN 0
                   WHEN p_buffer_mode = 'lead_time' THEN 0
                   WHEN p_buffer_mode = 'all_stage' THEN p.buffer_qty
                   WHEN p_buffer_mode = 'fg_stock' AND w.rseq = 0 THEN p.buffer_qty
                   ELSE 0
               END AS buffer_days,
               CASE WHEN p.is_inventory THEN 1.0
                    ELSE GREATEST(p.std_yield, 0.0001) / 100.0 END AS yield_frac,
               p.moq AS moq_src,
               p.gross_die_per_wafer AS gdpw,
               CASE WHEN w.rseq = n.n_stages - 1
                    THEN GREATEST(p.gross_die_per_wafer, 1) ELSE 1 END AS cap_div
        FROM walk w JOIN n ON n.family_id = w.family_id
        JOIN public.product p ON p.id = w.product_id
    ),
    b AS (
        SELECT a.*,
               CASE WHEN p_buffer_mode = 'lead_time'
                    THEN a.cycle_days + a.transit_days + a.buffer_src
                    ELSE a.cycle_days + a.transit_days END AS lead_days,
               -- FAB must start whole wafers even when no MOQ is stated
               CASE WHEN a.moq_src > 0 THEN a.moq_src
                    WHEN a.seq = 1     THEN GREATEST(a.gdpw, 1)
                    ELSE 0 END AS moq
        FROM a
    )
    INSERT INTO t_stage
    SELECT b.family_id,
           (SELECT product_name FROM public.product WHERE id = b.family_id),
           b.seq, b.rseq, b.n_stages, b.product_id, b.process, b.product_name, b.is_inventory,
           b.cycle_days, b.transit_days, b.lead_days, b.buffer_days, b.buffer_src,
           b.yield_frac, b.moq, b.moq_src, b.gdpw, b.cap_div,
           CASE WHEN b.seq = 1 THEN 'wafers' ELSE 'die' END,
           SUM(b.lead_days)   OVER (PARTITION BY b.family_id ORDER BY b.rseq),
           SUM(b.buffer_days) OVER (PARTITION BY b.family_id ORDER BY b.rseq),
           EXP(SUM(LN(b.yield_frac)) OVER (PARTITION BY b.family_id ORDER BY b.rseq)),
           COALESCE(SUM(b.lead_days) OVER (PARTITION BY b.family_id ORDER BY b.rseq
                        ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0),
           COALESCE(EXP(SUM(LN(b.yield_frac)) OVER (PARTITION BY b.family_id ORDER BY b.rseq
                        ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING)), 1.0)
    FROM b;

    IF NOT EXISTS (SELECT 1 FROM t_stage) THEN
        RAISE EXCEPTION 'No manufacturing flow found. public.product_flow must contain at least one chain ending in an FG product that is nobody''s parent.';
    END IF;

    ------------------------------------------------------------------
    -- 1a  validate each selected flow before calculating anything:
    --     exactly one root row, no repeated product (cyclic flow), one
    --     row per child product, at least two stages, first FAB, last FG.
    ------------------------------------------------------------------
    IF EXISTS (
        SELECT 1 FROM (
            SELECT family_id, n_stages, COUNT(*) n_rows, COUNT(DISTINCT product_id) n_distinct,
                   COUNT(*) FILTER (WHERE rseq = 0) n_roots,
                   MIN(process) FILTER (WHERE seq = 1) first_process,
                   MIN(process) FILTER (WHERE rseq = 0) last_process
            FROM t_stage GROUP BY family_id, n_stages
        ) f
        WHERE f.n_stages < 2
           OR f.n_rows <> f.n_distinct         -- repeated product = cyclic flow
           OR f.n_roots <> 1
           OR f.first_process IS DISTINCT FROM 'FAB'
           OR f.last_process  IS DISTINCT FROM 'FG'
    ) THEN
        RAISE EXCEPTION 'Invalid product flow for one or more selected finished goods: '
            'each must be a single acyclic chain of at least two stages, starting at FAB and ending at FG.';
    END IF;

    SELECT MAX(rseq), MAX(seq) INTO v_maxr, v_maxseq FROM t_stage;

    INSERT INTO public.plan_stage_model
    SELECT p_run_id, family_id, family_name, seq, rseq, n_stages, product_id, process,
           product_name, is_inventory, cycle_days, transit_days, lead_days,
           buffer_days, buffer_src, yield_frac, moq, moq_src, gdpw, cap_div, uom,
           cum_lead_days, cum_buffer_days, cum_yield, ds_lead_days, ds_yield
    FROM t_stage;

    ------------------------------------------------------------------
    -- 2  effective vendor capacity for this scenario
    ------------------------------------------------------------------
    DROP TABLE IF EXISTS t_cap;
    CREATE TEMP TABLE t_cap AS
    WITH base AS (
        SELECT vp.product_id, vp.vendor_id, v.name AS vendor_name,
               vp.capacity, vp.allocation, vp.priority
        FROM public.vendor_product vp
        JOIN public.vendor v ON v.id = vp.vendor_id
        WHERE EXISTS (SELECT 1 FROM t_stage s WHERE s.product_id = vp.product_id)
        UNION ALL
        SELECT (e->>'product_id')::uuid, (e->>'vendor_id')::uuid,
               COALESCE((SELECT name FROM public.vendor WHERE id = (e->>'vendor_id')::uuid), 'ADDED'),
               COALESCE((e->>'capacity')::numeric, 0),
               COALESCE((e->>'allocation')::numeric, 100),
               COALESCE((e->>'priority')::integer, 9)
        FROM jsonb_array_elements(COALESCE(p_extra_capacity, '[]'::jsonb)) e
    )
    SELECT product_id, vendor_id, vendor_name, capacity, allocation, priority,
           GREATEST(CASE p_alloc_mode
                      WHEN 'percent'  THEN capacity * allocation / 100.0
                      WHEN 'split'    THEN capacity
                      WHEN 'absolute' THEN allocation
                    END * p_capacity_mult, 0) AS weekly_capacity
    FROM base;

    DROP TABLE IF EXISTS t_capsum;
    CREATE TEMP TABLE t_capsum AS
    SELECT product_id, SUM(weekly_capacity) AS weekly_capacity
    FROM t_cap GROUP BY product_id;

    ------------------------------------------------------------------
    -- preflight: duplicate active business lot numbers are a hard error.
    -- The UNIQUE(lot_number) constraint (migration 002) is the primary
    -- guard; this protects against constraint drift or an incomplete
    -- migration on an older database.
    ------------------------------------------------------------------
    IF EXISTS (
        SELECT 1 FROM public.lot_table lt
        JOIN t_stage s ON s.product_id = lt.product_id
        GROUP BY lt.lot_number
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION 'Duplicate active business lot number(s) found in lot_table. '
            'Resolve via unique lot_number enforcement before generating a plan.';
    END IF;

    ------------------------------------------------------------------
    -- 3  flush every open lot forward to FG
    ------------------------------------------------------------------
    DROP TABLE IF EXISTS t_wip;
    CREATE TEMP TABLE t_wip AS
    WITH l AS (
        SELECT lt.id AS lot_id, lt.lot_number, lt.product_id, lt.vendor_id,
               lt.current_quantity, lt.start_date, lt.commit_date,
               lt.current_stage, lt.is_hold,
               s.family_id, s.seq, s.rseq, s.process, s.yield_frac, s.ds_yield,
               s.ds_lead_days, s.transit_days, s.cap_div, s.uom
        FROM public.lot_table lt
        JOIN t_stage s ON s.product_id = lt.product_id
    )
    SELECT l.lot_id, l.lot_number, l.family_id, l.product_id, l.process, l.current_stage,
           l.vendor_id, v.name AS vendor_name, l.seq, l.rseq,
           l.current_quantity AS qty_native, l.uom,
           l.start_date, l.commit_date, l.is_hold,
           CASE WHEN l.current_quantity <= 0 THEN false
                WHEN l.is_hold                   THEN false
                ELSE true END AS included,
           CASE WHEN l.current_quantity <= 0 THEN 'zero remaining quantity'
                WHEN l.is_hold                   THEN 'lot on hold'
                END AS exclude_reason,
           floor(l.current_quantity * l.cap_div * l.yield_frac * l.ds_yield) AS fg_equiv_qty,
           GREATEST(COALESCE(l.commit_date, l.start_date, p_plan_date), p_plan_date)
               + l.transit_days + l.ds_lead_days AS fg_available_date
    FROM l LEFT JOIN public.vendor v ON v.id = l.vendor_id;

    UPDATE t_wip SET fg_equiv_qty = 0 WHERE NOT included;

    INSERT INTO public.plan_wip_flush
    SELECT p_run_id, lot_id, lot_number, family_id, product_id, process, current_stage,
           vendor_id, vendor_name, qty_native, uom, start_date, commit_date, is_hold,
           included, exclude_reason, fg_equiv_qty, fg_available_date,
           public.work_week(fg_available_date)
    FROM t_wip;

    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'MEDIUM', 'lot_table', 'Held lots excluded from usable supply',
           process || ': ' || COUNT(*) || ' lot(s), ' || round(SUM(qty_native)) || ' ' || MIN(uom) || ' held'
    FROM t_wip WHERE is_hold GROUP BY process HAVING COUNT(*) > 0;

    ------------------------------------------------------------------
    -- 4  net demand: allocate the flush to demand FIFO, per family.
    --    Greedy FIFO is exactly the overlap of two cumulative interval
    --    sets, so no loop is needed.
    ------------------------------------------------------------------
    DROP TABLE IF EXISTS t_demand;
    CREATE TEMP TABLE t_demand AS
    SELECT d.id AS demand_id, COALESCE(s.family_id, d.product_id) AS family_id,
           d.product_id, d.requested_dock_date AS request_date,
           round(d.quantity_requested * p_demand_mult, 6) AS demand_qty,
           d.requested_dock_date - COALESCE(fg.buffer_days, 0)   AS buffered_due
    FROM public.demand d
    LEFT JOIN t_stage s  ON s.product_id = d.product_id
    LEFT JOIN t_stage fg ON fg.family_id = s.family_id AND fg.rseq = 0
    WHERE d.quantity_requested * p_demand_mult > 0
      AND (p_families IS NULL OR COALESCE(s.family_id, d.product_id) = ANY(p_families))
      AND EXISTS (SELECT 1 FROM t_stage x WHERE x.family_id = COALESCE(s.family_id, d.product_id));

    DROP TABLE IF EXISTS t_flushalloc;
    CREATE TEMP TABLE t_flushalloc AS
    WITH dd AS (
        SELECT demand_id, family_id, request_date, demand_qty,
               SUM(demand_qty) OVER (PARTITION BY family_id ORDER BY request_date, demand_id) AS c_end,
               SUM(demand_qty) OVER (PARTITION BY family_id ORDER BY request_date, demand_id) - demand_qty AS c_start
        FROM t_demand
    ),
    ss AS (
        SELECT lot_id, lot_number, family_id, product_id, process, rseq, vendor_name,
               fg_equiv_qty, fg_available_date,
               SUM(fg_equiv_qty) OVER (PARTITION BY family_id ORDER BY fg_available_date, rseq, lot_number, lot_id) AS c_end,
               SUM(fg_equiv_qty) OVER (PARTITION BY family_id ORDER BY fg_available_date, rseq, lot_number, lot_id) - fg_equiv_qty AS c_start
        FROM t_wip
        WHERE fg_equiv_qty > 0
    )
    SELECT dd.demand_id, dd.family_id, ss.lot_id, ss.lot_number, ss.product_id,
           ss.process, ss.rseq, ss.vendor_name, ss.fg_available_date,
           LEAST(dd.c_end, ss.c_end) - GREATEST(dd.c_start, ss.c_start) AS qty
    FROM dd JOIN ss ON ss.family_id = dd.family_id
                   AND LEAST(dd.c_end, ss.c_end) - GREATEST(dd.c_start, ss.c_start) > EPS;

    DROP TABLE IF EXISTS t_net;
    CREATE TEMP TABLE t_net AS
    SELECT d.demand_id, d.family_id, d.buffered_due,
           d.demand_qty - COALESCE(f.q, 0) AS net_qty
    FROM t_demand d
    LEFT JOIN (SELECT demand_id, SUM(qty) q FROM t_flushalloc GROUP BY 1) f
           ON f.demand_id = d.demand_id
    WHERE d.demand_qty - COALESCE(f.q, 0) > EPS;

    ------------------------------------------------------------------
    -- 5  PHASE A: backward explosion FG -> FAB with MOQ in closed form
    ------------------------------------------------------------------
    DROP TABLE IF EXISTS t_plan;
    CREATE TEMP TABLE t_plan (
        product_id uuid, rseq integer, week_start date,
        req_qty numeric, plan_qty numeric,
        PRIMARY KEY (product_id, week_start));
    DROP TABLE IF EXISTS t_peg;
    CREATE TEMP TABLE t_peg (
        product_id uuid, rseq integer, week_start date, demand_id uuid, qty numeric);
    CREATE INDEX t_peg_idx ON t_peg(product_id, week_start);

    DROP TABLE IF EXISTS t_req;
    CREATE TEMP TABLE t_req (product_id uuid, week_start date, qty numeric,
                             PRIMARY KEY (product_id, week_start));
    DROP TABLE IF EXISTS t_reqpeg;
    CREATE TEMP TABLE t_reqpeg (product_id uuid, week_start date, demand_id uuid, qty numeric);

    FOR v_r IN 0 .. v_maxr LOOP
        DELETE FROM t_req;
        DELETE FROM t_reqpeg;

        IF v_r = 0 THEN
            -- seed at FG. The buffer pull-in is applied here.
            INSERT INTO t_reqpeg(product_id, week_start, demand_id, qty)
            SELECT s.product_id,
                   GREATEST(public.week_monday(n.buffered_due - s.lead_days), v_plan_wk),
                   n.demand_id, SUM(n.net_qty)
            FROM t_net n JOIN t_stage s ON s.family_id = n.family_id AND s.rseq = 0
            GROUP BY 1, 2, 3;
        ELSE
            -- requirement at this stage comes from the PLANNED (post-MOQ)
            -- quantity of the stage below it, grossed up for this stage's
            -- yield and offset by this stage's lead time and buffer.
            INSERT INTO t_reqpeg(product_id, week_start, demand_id, qty)
            SELECT up.product_id,
                   GREATEST(public.week_monday(pg.week_start - up.lead_days - up.buffer_days), v_plan_wk),
                   pg.demand_id, SUM(pg.qty / up.yield_frac)
            FROM t_peg pg
            JOIN t_stage dn ON dn.product_id = pg.product_id AND dn.rseq = v_r - 1
            JOIN t_stage up ON up.family_id = dn.family_id AND up.rseq = v_r
            GROUP BY 1, 2, 3;
        END IF;

        CONTINUE WHEN NOT EXISTS (SELECT 1 FROM t_reqpeg);

        INSERT INTO t_req(product_id, week_start, qty)
        SELECT product_id, week_start, SUM(qty) FROM t_reqpeg GROUP BY 1, 2;

        -- MOQ: cumulative production P(w) = ceil(C(w)/moq)*moq
        INSERT INTO t_plan(product_id, rseq, week_start, req_qty, plan_qty)
        WITH c AS (
            SELECT r2.product_id, r2.week_start, r2.qty, s.moq,
                   SUM(r2.qty) OVER (PARTITION BY r2.product_id ORDER BY r2.week_start) AS c_end
            FROM t_req r2 JOIN t_stage s ON s.product_id = r2.product_id
        ), p AS (
            SELECT product_id, week_start, qty,
                   public.ceil_moq(c_end, moq) AS p_end,
                   COALESCE(LAG(public.ceil_moq(c_end, moq))
                            OVER (PARTITION BY product_id ORDER BY week_start), 0) AS p_start
            FROM c
        )
        SELECT product_id, v_r, week_start, qty, p_end - p_start FROM p;

        -- attribute demand to the week that actually produces it
        INSERT INTO t_peg(product_id, rseq, week_start, demand_id, qty)
        WITH rp AS (
            SELECT product_id, week_start, demand_id, qty,
                   SUM(qty) OVER (PARTITION BY product_id
                                  ORDER BY week_start, demand_id NULLS LAST) AS c_end,
                   SUM(qty) OVER (PARTITION BY product_id
                                  ORDER BY week_start, demand_id NULLS LAST) - qty AS c_start
            FROM (SELECT product_id, week_start, demand_id, SUM(qty) qty
                  FROM t_reqpeg GROUP BY 1,2,3) z
        ), pw AS (
            SELECT product_id, week_start, plan_qty,
                   SUM(plan_qty) OVER (PARTITION BY product_id ORDER BY week_start) AS c_end,
                   SUM(plan_qty) OVER (PARTITION BY product_id ORDER BY week_start) - plan_qty AS c_start
            FROM t_plan WHERE rseq = v_r
        )
        SELECT pw.product_id, v_r, pw.week_start, rp.demand_id,
               LEAST(rp.c_end, pw.c_end) - GREATEST(rp.c_start, pw.c_start)
        FROM rp JOIN pw ON pw.product_id = rp.product_id
        WHERE LEAST(rp.c_end, pw.c_end) - GREATEST(rp.c_start, pw.c_start) > EPS;

        -- MOQ uplift belongs to no demand line: carry it as a NULL peg so
        -- the peg set always sums exactly to the plan.
        INSERT INTO t_peg(product_id, rseq, week_start, demand_id, qty)
        SELECT pl.product_id, v_r, pl.week_start, NULL, pl.plan_qty - COALESCE(x.q, 0)
        FROM t_plan pl
        LEFT JOIN (SELECT product_id, week_start, SUM(qty) q FROM t_peg
                   WHERE rseq = v_r GROUP BY 1,2) x
               ON x.product_id = pl.product_id AND x.week_start = pl.week_start
        WHERE pl.rseq = v_r AND pl.plan_qty - COALESCE(x.q, 0) > EPS;

        DELETE FROM t_plan WHERE rseq = v_r AND plan_qty <= EPS;
    END LOOP;

    ------------------------------------------------------------------
    -- 6  PHASE B: forward push FAB -> FG under capacity and MOQ.
    --    A week starts what has physically arrived, capped by capacity,
    --    in whole MOQ lots; anything not started stays queued. Material
    --    that has arrived but is wanted later is pulled forward to
    --    complete a lot. This is the step that keeps every weekly build
    --    an exact MOQ multiple after re-timing.
    ------------------------------------------------------------------
    DROP TABLE IF EXISTS t_arrive;
    CREATE TEMP TABLE t_arrive (product_id uuid, week_start date, qty numeric);
    CREATE INDEX t_arrive_idx ON t_arrive(product_id, week_start);
    DROP TABLE IF EXISTS t_start;
    CREATE TEMP TABLE t_start (product_id uuid, week_start date, qty numeric,
                               PRIMARY KEY (product_id, week_start));
    DROP TABLE IF EXISTS t_wk;
    CREATE TEMP TABLE t_wk (week_start date PRIMARY KEY, arrive numeric, desired numeric);

    FOR v_seq IN 1 .. v_maxseq LOOP
        FOR st IN SELECT * FROM t_stage WHERE seq = v_seq ORDER BY family_id LOOP

            v_moq    := st.moq;
            SELECT weekly_capacity INTO v_capnat FROM t_capsum WHERE product_id = st.product_id;
            v_capdie := CASE WHEN v_capnat IS NULL THEN NULL ELSE v_capnat * st.cap_div END;

            IF v_capdie IS NOT NULL AND v_moq > 0 AND v_capdie < v_moq - EPS THEN
                INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
                VALUES (p_run_id, 'HIGH', 'capacity',
                        'MOQ is larger than one week of capacity - a lot cannot be started inside a week',
                        st.process || ': MOQ ' || round(v_moq) || ' die vs capacity '
                          || round(v_capdie) || ' die/week. Capacity treated as one lot.');
                v_capdie := v_moq;
            END IF;

            DELETE FROM t_wk;
            IF v_seq = 1 THEN
                INSERT INTO t_wk(week_start, arrive, desired)
                SELECT GREATEST(week_start, v_plan_wk), SUM(plan_qty), SUM(plan_qty)
                FROM t_plan WHERE product_id = st.product_id GROUP BY 1;
            ELSE
                INSERT INTO t_wk(week_start, arrive, desired)
                SELECT wk, SUM(a), SUM(d)
                FROM (
                    SELECT GREATEST(week_start, v_plan_wk) AS wk, qty AS a, 0::numeric AS d
                    FROM t_arrive WHERE product_id = st.product_id
                    UNION ALL
                    SELECT GREATEST(week_start, v_plan_wk), 0::numeric, plan_qty
                    FROM t_plan WHERE product_id = st.product_id
                ) z GROUP BY wk;
            END IF;

            CONTINUE WHEN NOT EXISTS (SELECT 1 FROM t_wk);

            SELECT MIN(week_start), MAX(week_start), COALESCE(SUM(desired), 0)
              INTO v_minwk, v_maxwk, v_destot FROM t_wk;

            v_pool := 0; v_descum := 0; v_startcum := 0;

            FOR r IN SELECT gs::date AS wk
                     FROM generate_series(v_minwk, v_maxwk + (p_horizon_weeks * 7),
                                          interval '7 days') gs
            LOOP
                SELECT COALESCE(SUM(arrive), 0), COALESCE(SUM(desired), 0)
                  INTO v_arr, v_des FROM t_wk WHERE week_start = r.wk;

                v_pool   := v_pool + v_arr;
                v_descum := v_descum + v_des;
                v_want   := v_descum - v_startcum;
                v_take   := 0;

                IF v_want > EPS AND v_pool > EPS THEN
                    v_take := v_pool;
                    IF v_capdie IS NOT NULL THEN v_take := LEAST(v_take, v_capdie); END IF;
                    IF v_moq > 0 THEN
                        v_take := public.floor_moq(v_take, v_moq);
                        v_take := LEAST(v_take, public.ceil_moq(v_want, v_moq));
                    ELSE
                        v_take := LEAST(v_take, v_want);
                    END IF;
                    v_take := LEAST(v_take, v_pool);
                    IF v_take < EPS THEN v_take := 0; END IF;
                END IF;

                IF v_take > EPS THEN
                    INSERT INTO t_start(product_id, week_start, qty)
                    VALUES (st.product_id, r.wk, v_take)
                    ON CONFLICT (product_id, week_start)
                    DO UPDATE SET qty = t_start.qty + EXCLUDED.qty;

                    v_pool     := v_pool - v_take;
                    v_startcum := v_startcum + v_take;

                    INSERT INTO t_arrive(product_id, week_start, qty)
                    SELECT dn.product_id,
                           public.week_monday(r.wk + st.lead_days),
                           v_take * st.yield_frac
                    FROM t_stage dn
                    WHERE dn.family_id = st.family_id AND dn.seq = st.seq + 1;
                END IF;

                EXIT WHEN v_startcum >= v_destot - EPS AND r.wk >= v_maxwk;
            END LOOP;

            IF v_startcum < v_destot - EPS THEN
                INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
                VALUES (p_run_id, 'HIGH', 'capacity',
                        'Planning horizon exhausted before the plan could be started',
                        st.process || ': ' || round(v_destot - v_startcum)
                          || ' die still queued after ' || p_horizon_weeks || ' weeks');
            END IF;
        END LOOP;
    END LOOP;

    ------------------------------------------------------------------
    -- 6b  re-attribute demand to the weeks that actually start.
    --     Cumulative overlap of the phase-A attribution against the
    --     phase-B start schedule; both sum to the same total, so this
    --     is a pure re-timing.
    ------------------------------------------------------------------
    DROP TABLE IF EXISTS t_pegb;
    CREATE TEMP TABLE t_pegb AS
    WITH a AS (
        SELECT product_id, week_start, demand_id, qty,
               SUM(qty) OVER (PARTITION BY product_id
                              ORDER BY week_start, demand_id NULLS LAST) AS c_end,
               SUM(qty) OVER (PARTITION BY product_id
                              ORDER BY week_start, demand_id NULLS LAST) - qty AS c_start
        FROM (SELECT product_id, GREATEST(week_start, v_plan_wk) AS week_start,
                     demand_id, SUM(qty) qty
              FROM t_peg GROUP BY 1,2,3) z
    ), b AS (
        SELECT product_id, week_start, qty,
               SUM(qty) OVER (PARTITION BY product_id ORDER BY week_start) AS c_end,
               SUM(qty) OVER (PARTITION BY product_id ORDER BY week_start) - qty AS c_start
        FROM t_start
    )
    SELECT b.product_id, b.week_start, a.demand_id, a.week_start AS wanted_week,
           LEAST(a.c_end, b.c_end) - GREATEST(a.c_start, b.c_start) AS qty
    FROM a JOIN b ON b.product_id = a.product_id
    WHERE LEAST(a.c_end, b.c_end) - GREATEST(a.c_start, b.c_start) > EPS;

    CREATE INDEX t_pegb_idx ON t_pegb(product_id, week_start);

    ------------------------------------------------------------------
    -- 7  write the build plan
    ------------------------------------------------------------------
    INSERT INTO public.plan_build
    SELECT p_run_id, s.family_id, s.seq, t.product_id, s.process, s.product_name,
           public.work_week(t.week_start), t.week_start,
           round(t.qty, 2),
           round(t.qty / s.cap_div, 4),
           round(t.qty * s.yield_frac, 2),
           round(COALESCE(pl.req_qty, 0), 2),
           round(t.qty - COALESCE(pl.req_qty, 0), 2),
           s.lead_days,
           t.week_start + s.lead_days,
           public.work_week(t.week_start + s.lead_days)
    FROM t_start t
    JOIN t_stage s ON s.product_id = t.product_id
    LEFT JOIN t_plan pl ON pl.product_id = t.product_id AND pl.week_start = t.week_start;

    INSERT INTO public.plan_peg
    SELECT p_run_id, s.family_id, s.seq, g.product_id, s.process,
           public.work_week(g.week_start), g.week_start, g.demand_id, round(g.qty, 4)
    FROM (SELECT product_id, week_start, demand_id, SUM(qty) qty
          FROM t_pegb GROUP BY 1,2,3) g
    JOIN t_stage s ON s.product_id = g.product_id;

    -- re-timing record
    INSERT INTO public.plan_schedule_move
    SELECT p_run_id, s.family_id, m.product_id, s.process,
           public.work_week(m.wanted_week), public.work_week(m.week_start),
           ((m.week_start - m.wanted_week) / 7)::int,
           round(SUM(m.qty) / s.cap_div, 2), s.uom,
           CASE WHEN m.week_start > m.wanted_week THEN 'push-out' ELSE 'pull-in' END
    FROM t_pegb m JOIN t_stage s ON s.product_id = m.product_id
    WHERE m.week_start <> m.wanted_week
    GROUP BY s.family_id, m.product_id, s.process, m.wanted_week, m.week_start, s.cap_div, s.uom;

    ------------------------------------------------------------------
    -- 8  vendor allocation by priority, and capacity tagged to demand
    ------------------------------------------------------------------
    INSERT INTO public.plan_capacity_allocation
    WITH need AS (
        SELECT t.product_id, s.family_id, s.process, s.uom, t.week_start,
               t.qty / s.cap_div AS native
        FROM t_start t JOIN t_stage s ON s.product_id = t.product_id
        WHERE EXISTS (SELECT 1 FROM t_cap c WHERE c.product_id = t.product_id)
    ), v AS (
        SELECT product_id, vendor_id, vendor_name, priority, weekly_capacity,
               SUM(weekly_capacity) OVER (PARTITION BY product_id
                    ORDER BY priority, weekly_capacity DESC, vendor_name) AS c_end,
               SUM(weekly_capacity) OVER (PARTITION BY product_id
                    ORDER BY priority, weekly_capacity DESC, vendor_name) - weekly_capacity AS c_start
        FROM t_cap
    )
    SELECT p_run_id, n.family_id, n.product_id, n.process,
           public.work_week(n.week_start), n.week_start,
           v.vendor_id, v.vendor_name, v.priority, n.uom,
           round(LEAST(n.native, v.c_end) - v.c_start, 2),
           v.weekly_capacity,
           round((LEAST(n.native, v.c_end) - v.c_start) / NULLIF(v.weekly_capacity, 0), 4),
           0
    FROM need n JOIN v ON v.product_id = n.product_id
    WHERE LEAST(n.native, v.c_end) - v.c_start > EPS;

    INSERT INTO public.plan_capacity_allocation
    SELECT p_run_id, s.family_id, t.product_id, s.process,
           public.work_week(t.week_start), t.week_start,
           NULL, '** NO CAPACITY **', 99, s.uom,
           0, 0, NULL,
           round(t.qty / s.cap_div - COALESCE(c.cap, 0), 2)
    FROM t_start t
    JOIN t_stage s ON s.product_id = t.product_id
    JOIN (SELECT product_id, SUM(weekly_capacity) cap FROM t_cap GROUP BY 1) c
      ON c.product_id = t.product_id
    WHERE t.qty / s.cap_div - c.cap > EPS;

    INSERT INTO public.plan_capacity_demand
    SELECT p_run_id, s.family_id, a.product_id, a.process, a.work_week, a.week_start,
           a.vendor_id, a.vendor_name, g.demand_id, s.uom,
           round(g.qty / s.cap_div * (a.allocated_qty / NULLIF(tot.native, 0)), 4)
    FROM public.plan_capacity_allocation a
    JOIN t_stage s ON s.product_id = a.product_id
    JOIN (SELECT product_id, week_start, demand_id, SUM(qty) qty
          FROM t_pegb GROUP BY 1,2,3) g
      ON g.product_id = a.product_id AND g.week_start = a.week_start
    JOIN (SELECT t.product_id, t.week_start, t.qty / s2.cap_div AS native
          FROM t_start t JOIN t_stage s2 ON s2.product_id = t.product_id) tot
      ON tot.product_id = a.product_id AND tot.week_start = a.week_start
    WHERE a.run_id = p_run_id AND a.vendor_id IS NOT NULL
      AND g.qty / s.cap_div * (a.allocated_qty / NULLIF(tot.native, 0)) > 0.00005;

    ------------------------------------------------------------------
    -- 9  peg supply to demand and report service
    ------------------------------------------------------------------
    INSERT INTO public.plan_demand_peg
    -- (a) covered by the WIP / inventory flush
    SELECT p_run_id, f.demand_id, f.family_id, d.request_date,
           public.work_week(d.request_date), d.buffered_due, d.demand_qty,
           CASE WHEN f.rseq = 0 THEN 'FG inventory'
                ELSE 'WIP flush (' || f.process || ')' END,
           f.process, f.lot_number, f.vendor_name, round(f.qty, 2),
           f.fg_available_date, public.work_week(f.fg_available_date),
           GREATEST(f.fg_available_date, d.request_date),
           GREATEST(f.fg_available_date, d.request_date) - d.request_date,
           CASE WHEN f.fg_available_date <= d.request_date THEN 'ON TIME' ELSE 'LATE' END,
           f.fg_available_date <= d.buffered_due
    FROM t_flushalloc f JOIN t_demand d ON d.demand_id = f.demand_id
    UNION ALL
    -- (b) covered by new builds landing out of FG
    SELECT p_run_id, g.demand_id, s.family_id, d.request_date,
           public.work_week(d.request_date), d.buffered_due, d.demand_qty,
           'New build', s.process, 'Build ' || public.work_week(g.week_start), NULL,
           round(SUM(g.qty), 2),
           g.week_start + s.lead_days, public.work_week(g.week_start + s.lead_days),
           GREATEST(g.week_start + s.lead_days, d.request_date),
           GREATEST(g.week_start + s.lead_days, d.request_date) - d.request_date,
           CASE WHEN g.week_start + s.lead_days <= d.request_date THEN 'ON TIME' ELSE 'LATE' END,
           g.week_start + s.lead_days <= d.buffered_due
    FROM t_pegb g
    JOIN t_stage s  ON s.product_id = g.product_id AND s.rseq = 0
    JOIN t_demand d ON d.demand_id = g.demand_id
    GROUP BY g.demand_id, s.family_id, d.request_date, d.buffered_due, d.demand_qty,
             s.process, g.week_start, s.lead_days;

    -- (c) anything still uncovered
    INSERT INTO public.plan_demand_peg
    SELECT p_run_id, d.demand_id, d.family_id, d.request_date,
           public.work_week(d.request_date), d.buffered_due, d.demand_qty,
           '** UNMET **', NULL, NULL, NULL,
           round(d.demand_qty - COALESCE(x.q, 0), 2),
           NULL, NULL, NULL, NULL, 'SHORT', false
    FROM t_demand d
    LEFT JOIN (SELECT demand_id, SUM(qty) q FROM public.plan_demand_peg
               WHERE run_id = p_run_id GROUP BY 1) x ON x.demand_id = d.demand_id
    WHERE d.demand_qty - COALESCE(x.q, 0) > 0.005;

    INSERT INTO public.plan_demand_summary
    SELECT p_run_id, d.demand_id, d.family_id, d.product_id, d.request_date,
           public.work_week(d.request_date), d.buffered_due, d.demand_qty,
           COALESCE(SUM(pg.qty) FILTER (WHERE pg.status = 'ON TIME'), 0),
           COALESCE(SUM(pg.qty) FILTER (WHERE pg.status = 'LATE'), 0),
           COALESCE(SUM(pg.qty) FILTER (WHERE pg.status = 'SHORT'), 0),
           COALESCE(SUM(pg.qty) FILTER (WHERE pg.meets_buffer), 0),
           COALESCE(MAX(pg.days_late), 0),
           CASE WHEN COALESCE(SUM(pg.qty) FILTER (WHERE pg.status = 'SHORT'), 0) > 0.005 THEN 'Short'
                WHEN COALESCE(SUM(pg.qty) FILTER (WHERE pg.status = 'LATE'), 0)  > 0.005 THEN 'Late'
                ELSE 'On time' END
    FROM t_demand d
    LEFT JOIN public.plan_demand_peg pg ON pg.run_id = p_run_id AND pg.demand_id = d.demand_id
    GROUP BY d.demand_id, d.family_id, d.product_id, d.request_date, d.buffered_due, d.demand_qty;

    ------------------------------------------------------------------
    -- 10  data quality and planning flags
    ------------------------------------------------------------------
    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'INFO', 'lot_table', 'Lot excluded from the plan',
           lot_number || ': ' || exclude_reason
    FROM t_wip WHERE NOT included;

    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'HIGH', 'lot_table',
           'Same lot number exists at two stages - possible double count',
           lot_number || ' appears at ' ||
           string_agg(process || ' (' || qty_native || ' ' || uom || ')', ' and ' ORDER BY rseq)
    FROM t_wip GROUP BY lot_number HAVING COUNT(DISTINCT product_id) > 1;

    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'MEDIUM', 'lot_table', 'start_date is after commit_date',
           lot_number || ': start ' || start_date || ' > commit ' || commit_date
    FROM t_wip WHERE start_date > commit_date;

    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'MEDIUM', 'lot_table',
           'commit_date is in the past - lot is overdue, treated as available on the plan date',
           lot_number || ' at ' || COALESCE(current_stage, process) || ' committed ' || commit_date
    FROM t_wip WHERE commit_date < p_plan_date AND included AND rseq > 0;

    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'MEDIUM', 'lot_table', 'Lot is on hold but included in the plan',
           lot_number || ' at ' || COALESCE(current_stage, process)
    FROM t_wip WHERE is_hold AND included;

    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT DISTINCT p_run_id, 'MEDIUM', 'vendor_product',
           'WIP sits at a vendor with no vendor_product capacity row',
           'lot ' || w.lot_number || ': ' || COALESCE(w.vendor_name, 'unknown vendor')
             || ' is not contracted for ' || w.process
    FROM t_wip w
    WHERE w.included
      AND EXISTS (SELECT 1 FROM t_cap c WHERE c.product_id = w.product_id)
      AND NOT EXISTS (SELECT 1 FROM t_cap c
                      WHERE c.product_id = w.product_id AND c.vendor_id = w.vendor_id);

    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'HIGH', 'vendor_product', 'Single-source process - no alternate vendor',
           s.family_name || ' ' || s.process || ' runs only at ' || MIN(c.vendor_name)
    FROM t_cap c JOIN t_stage s ON s.product_id = c.product_id
    GROUP BY s.family_id, s.family_name, s.process HAVING COUNT(*) = 1;

    -- Check 26 companion: a vendor line committed beyond 100% is silent
    -- otherwise (each product row can read healthy on its own).
    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'HIGH', 'vendor_product', 'Vendor line allocated beyond 100 percent',
           v.name || ' ' || p.process || ': allocations sum to ' || SUM(vp.allocation) || '%'
    FROM public.vendor_product vp
    JOIN public.product p ON p.id = vp.product_id
    JOIN public.vendor v ON v.id = vp.vendor_id
    WHERE EXISTS (SELECT 1 FROM t_stage s WHERE s.product_id = vp.product_id)
    GROUP BY vp.vendor_id, p.process, v.name HAVING SUM(vp.allocation) > 100;

    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'MEDIUM', 'product',
           'Non-inventory stage has no vendor capacity - treated as unconstrained',
           s.family_name || ' ' || s.process || ' (' || s.product_name || ')'
    FROM t_stage s
    WHERE NOT s.is_inventory
      AND NOT EXISTS (SELECT 1 FROM t_cap c WHERE c.product_id = s.product_id);

    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'MEDIUM', 'demand', 'Demand dated before the plan date',
           COUNT(*) || ' line(s), ' || round(SUM(demand_qty)) || ' units, earliest ' || MIN(request_date)
    FROM t_demand WHERE request_date < p_plan_date HAVING COUNT(*) > 0;

    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'HIGH', 'demand', 'Demand is placed on a product that is not an FG stage',
           d.product_id || ' is at ' || s.process || ' (seq ' || s.seq
             || ') - netted at the FG of its family'
    FROM public.demand d JOIN t_stage s ON s.product_id = d.product_id
    WHERE s.rseq <> 0
    GROUP BY d.product_id, s.process, s.seq;

    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'HIGH', 'product', 'FAB MOQ is not a whole number of wafers',
           s.process || ': MOQ ' || s.moq_src || ' die / ' || s.gdpw || ' die per wafer = '
             || round(s.moq_src / NULLIF(s.gdpw, 0), 4) || ' wafers'
    FROM t_stage s
    WHERE s.seq = 1 AND s.moq_src > 0 AND s.gdpw > 0
      AND abs(s.moq_src / s.gdpw - round(s.moq_src / s.gdpw)) > 0.0001;

    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'HIGH', 'product_flow', 'Product is not reachable from any FG root',
           p.process || ' (' || p.product_name || ') has no path to an FG product'
    FROM public.product p
    WHERE EXISTS (SELECT 1 FROM public.product_flow f WHERE f.product_id = p.id)
      AND NOT EXISTS (SELECT 1 FROM t_stage s WHERE s.product_id = p.id)
      AND p_families IS NULL;

    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'HIGH', 'capacity', 'Volume could not be allocated - no vendor capacity',
           process || ' ' || work_week || ': ' || unallocated_qty || ' ' || uom
    FROM public.plan_capacity_allocation
    WHERE run_id = p_run_id AND unallocated_qty > 0;

    INSERT INTO public.plan_message(run_id, severity, area, issue, detail)
    SELECT p_run_id, 'INFO', 'plan', 'Build carried forward as excess FG inventory (MOQ uplift)',
           round(SUM(qty)) || ' die at ' || s.process
    FROM t_pegb g JOIN t_stage s ON s.product_id = g.product_id AND s.rseq = 0
    WHERE g.demand_id IS NULL
    GROUP BY s.process HAVING SUM(qty) > 0.5;

    ------------------------------------------------------------------
    -- 11  headline metrics
    ------------------------------------------------------------------
    SELECT COUNT(*) INTO v_nlots FROM t_wip WHERE included;

    -- Item 11: the core writes metrics only. execute_mes_plan sets the
    -- final status (COMPLETE/NEEDS_REVIEW) and finished_at after validation.
    UPDATE public.plan_run
    SET metrics = (
            SELECT jsonb_build_object(
              'families',           (SELECT COUNT(DISTINCT family_id) FROM t_stage),
              'stages',             (SELECT COUNT(*) FROM t_stage),
              'demand_lines',       COUNT(*),
              'demand_qty',         round(COALESCE(SUM(demand_qty), 0), 2),
              'on_time_qty',        round(COALESCE(SUM(on_time_qty), 0), 2),
              'late_qty',           round(COALESCE(SUM(late_qty), 0), 2),
              'unmet_qty',          round(COALESCE(SUM(unmet_qty), 0), 2),
              'buffer_met_qty',     round(COALESCE(SUM(buffer_met_qty), 0), 2),
              'on_time_pct',        round(100 * COALESCE(SUM(on_time_qty), 0)
                                          / NULLIF(SUM(demand_qty), 0), 2),
              'buffer_met_pct',     round(100 * COALESCE(SUM(buffer_met_qty), 0)
                                          / NULLIF(SUM(demand_qty), 0), 2),
              'lines_late_or_short',COUNT(*) FILTER (WHERE status <> 'On time'),
              'max_days_late',      COALESCE(MAX(max_days_late), 0),
              'fab_starts_native',  (SELECT round(COALESCE(SUM(start_native), 0), 2)
                                     FROM public.plan_build WHERE run_id = p_run_id AND seq = 1),
              'fab_starts_die',     (SELECT round(COALESCE(SUM(start_qty), 0), 2)
                                     FROM public.plan_build WHERE run_id = p_run_id AND seq = 1),
              'lots_flushed',       v_nlots,
              'wip_flush_fg_equiv', (SELECT COALESCE(SUM(fg_equiv_qty), 0)
                                     FROM public.plan_wip_flush WHERE run_id = p_run_id),
              'moq_uplift_qty',     (SELECT round(COALESCE(SUM(qty), 0), 2) FROM public.plan_peg
                                     WHERE run_id = p_run_id AND demand_id IS NULL AND seq = 1),
              'pipeline_lead_days', (SELECT MAX(cum_lead_days)
                                     FROM public.plan_stage_model WHERE run_id = p_run_id),
              'plan_lead_days',     (SELECT MAX(cum_lead_days + cum_buffer_days)
                                     FROM public.plan_stage_model WHERE run_id = p_run_id),
              'cum_yield',          (SELECT round(MIN(cum_yield), 6)
                                     FROM public.plan_stage_model WHERE run_id = p_run_id AND seq = 1),
              'schedule_moves',     (SELECT COUNT(*) FROM public.plan_schedule_move WHERE run_id = p_run_id),
              'unallocated_qty',    (SELECT COALESCE(SUM(unallocated_qty), 0)
                                     FROM public.plan_capacity_allocation WHERE run_id = p_run_id),
              'peak_utilisation',   (SELECT round(100 * MAX(utilisation), 1)
                                     FROM public.plan_capacity_allocation
                                     WHERE run_id = p_run_id AND vendor_id IS NOT NULL),
              'high_flags',         (SELECT COUNT(*) FROM public.plan_message
                                     WHERE run_id = p_run_id AND severity = 'HIGH')
            )
            FROM public.plan_demand_summary WHERE run_id = p_run_id)
    WHERE run_id = p_run_id;

    RAISE NOTICE 'Build plan run % calculation complete', p_run_id;
END;
$procedure$;

revoke execute on procedure public.generate_build_plan_core(
  bigint, date, text, text, numeric, numeric, jsonb, integer, uuid[]
) from public;

-- ---------------------------------------------------------------------------
-- validate_run: preserves all 25 existing checks, adds check 26.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_run(p_run_id bigint)
RETURNS TABLE (check_no int, check_name text, passed boolean, detail text)
LANGUAGE plpgsql STABLE AS $fn$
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
    RETURN QUERY
    SELECT 7, 'Planned demand total equals the demand table times demand_mult',
           abs(COALESCE((SELECT SUM(demand_qty) FROM public.plan_demand_summary WHERE run_id = p_run_id), 0)
             - COALESCE((SELECT SUM(round(quantity_requested * v_dmult, 6)) FROM public.demand
                         WHERE quantity_requested * v_dmult > 0), 0)) < 0.02,
           'source vs plan';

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
    -- 26 -----------------------------------------------------------
    -- Nothing at the schema or planner level checks that allocations at one
    -- vendor and process sum to 100 percent or less. Verified 2026-08-16:
    -- two families at 100/100 on one vendor line commit 200 percent of a
    -- 100-wafer fab and unallocated_qty still reads 0.00 on both rows.
    RETURN QUERY
    WITH totals AS (
        SELECT vp.vendor_id, p.process, v.name AS vendor_name, SUM(vp.allocation) AS pct
        FROM public.vendor_product vp
        JOIN public.product p ON p.id = vp.product_id
        JOIN public.vendor v ON v.id = vp.vendor_id
        GROUP BY vp.vendor_id, p.process, v.name
    )
    SELECT 26, 'No vendor line is allocated beyond 100 percent',
           NOT EXISTS (SELECT 1 FROM totals WHERE pct > 100),
           COALESCE((SELECT string_agg(vendor_name || ' ' || process || ' = ' || pct || '%', ', ')
                     FROM totals WHERE pct > 100),
                    'all vendor lines within 100%');
END;
$fn$;

-- ---------------------------------------------------------------------------
-- execute_mes_plan: the only application-facing planner entry point.
-- SECURITY DEFINER so mes_app_runtime (Task 7) can call it without direct
-- write access to generated plan tables.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE public.execute_mes_plan(
  INOUT p_run_id bigint DEFAULT NULL::bigint,
  IN p_scenario text DEFAULT 'Baseline',
  IN p_plan_date date DEFAULT CURRENT_DATE,
  IN p_finished_good_product_ids uuid[] DEFAULT NULL::uuid[],
  IN p_horizon_weeks integer DEFAULT 52,
  IN p_buffer_mode text DEFAULT 'fg_stock',
  IN p_alloc_mode text DEFAULT 'percent',
  IN p_capacity_scale numeric DEFAULT 1.0,
  IN p_demand_scale numeric DEFAULT 1.0
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $procedure$
DECLARE
  v_has_failed_validation boolean;
  v_has_high_message boolean;
  v_failure_code text;
BEGIN
  IF p_run_id IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'p_run_id must be null for a new plan';
  END IF;
  IF p_finished_good_product_ids IS NOT NULL
     AND cardinality(p_finished_good_product_ids) = 0 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'select at least one finished good, or null for all';
  END IF;
  IF p_finished_good_product_ids IS NOT NULL AND EXISTS (
    SELECT 1 FROM unnest(p_finished_good_product_ids) AS sel(id)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.fg_products() f
      JOIN public.product pr ON pr.id = f.product_id
      WHERE f.product_id = sel.id AND pr.process = 'FG'
    )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'every selected product must be a finished-good root';
  END IF;
  IF p_horizon_weeks NOT IN (13, 26, 52) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'horizon must be 13, 26, or 52 weeks';
  END IF;
  IF p_capacity_scale <= 0 OR p_capacity_scale > 10
     OR p_demand_scale <= 0 OR p_demand_scale > 10 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'scale must be greater than 0 and at most 10';
  END IF;

  INSERT INTO public.plan_run(label, plan_date, params, status)
  VALUES (
    btrim(p_scenario),
    p_plan_date,
    jsonb_build_object(
      'finished_good_product_ids', to_jsonb(
        COALESCE(p_finished_good_product_ids,
                 ARRAY(SELECT product_id FROM public.fg_products()))
      ),
      'horizon_weeks', p_horizon_weeks,
      'buffer_mode', p_buffer_mode,
      'alloc_mode', p_alloc_mode,
      'capacity_mult', p_capacity_scale,
      'demand_mult', p_demand_scale,
      'include_hold', false
    ),
    'RUNNING'
  )
  RETURNING run_id INTO p_run_id;

  BEGIN
    CALL public.generate_build_plan_core(
      p_run_id,
      p_plan_date,
      p_buffer_mode,
      p_alloc_mode,
      p_capacity_scale,
      p_demand_scale,
      NULL::jsonb,
      p_horizon_weeks,
      p_finished_good_product_ids
    );

    INSERT INTO public.plan_validation(run_id, check_no, check_name, passed, detail)
    SELECT p_run_id, check_no, check_name, passed, detail
    FROM public.validate_run(p_run_id);

    SELECT EXISTS (
      SELECT 1 FROM public.plan_validation
      WHERE run_id = p_run_id AND NOT passed
    ) INTO v_has_failed_validation;

    SELECT EXISTS (
      SELECT 1 FROM public.plan_message
      WHERE run_id = p_run_id AND severity = 'HIGH'
    ) INTO v_has_high_message;

    UPDATE public.plan_run
    SET status = CASE
          WHEN v_has_failed_validation OR v_has_high_message THEN 'NEEDS_REVIEW'
          ELSE 'COMPLETE'
        END,
        finished_at = clock_timestamp(),
        failure_code = NULL,
        failure_message = NULL
    WHERE run_id = p_run_id;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_failure_code = RETURNED_SQLSTATE;
    UPDATE public.plan_run
    SET status = 'FAILED',
        finished_at = clock_timestamp(),
        failure_code = v_failure_code,
        failure_message = 'Planning calculation failed. Review server logs and source-data messages.'
    WHERE run_id = p_run_id;
    RAISE LOG 'MES plan run % failed with SQLSTATE %', p_run_id, v_failure_code;
  END;
END;
$procedure$;

revoke execute on procedure public.execute_mes_plan(
  bigint, text, date, uuid[], integer, text, text, numeric, numeric
) from public;
