-- =====================================================================
--  Phoenix MES — regression fixture
-- =====================================================================
--  Deterministic seed data for planner regression. Version-controlled so
--  golden metrics survive real data entry, unlike a production snapshot.
--
--  Adds a SECOND product family (Apollo / AP) that shares TSMC fab and
--  ASE assembly with Phoenix. This is what the single-family Phoenix
--  dataset cannot exercise: two families competing for one vendor.
--
--  Also seeds three edge cases the current data has none of:
--    * a held lot            (is_hold = true, must contribute no supply)
--    * a zero-quantity lot   (excluded, INFO message)
--    * an MOQ boundary       (demand just over one FAB MOQ of 52,350)
--
--  Idempotent: deletes its own rows by fixed UUID, then reinserts.
--  Run against a NON-PRODUCTION database only.
--
--  Usage:
--    psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f db/fixtures/regression.sql
-- =====================================================================

\set ON_ERROR_STOP on

DO $$
BEGIN
    IF current_database() = 'gsme_db' THEN
        RAISE EXCEPTION 'Refusing to seed fixtures into gsme_db (production).';
    END IF;
END $$;

BEGIN;

-- ---------------------------------------------------------------------
-- Teardown (fixed UUIDs only — leaves Phoenix source data untouched)
-- ---------------------------------------------------------------------
DELETE FROM demand         WHERE id            IN ('d0000000-0000-0000-0000-000000000001',
                                                   'd0000000-0000-0000-0000-000000000002',
                                                   'd0000000-0000-0000-0000-000000000003');
DELETE FROM lot_table      WHERE id            IN ('10000000-0000-0000-0000-000000000001',
                                                   '10000000-0000-0000-0000-000000000002',
                                                   '10000000-0000-0000-0000-000000000003');
DELETE FROM vendor_product WHERE id            IN ('c0000000-0000-0000-0000-000000000001',
                                                   'c0000000-0000-0000-0000-000000000002',
                                                   'c0000000-0000-0000-0000-000000000003');
DELETE FROM product_flow   WHERE product_id    IN ('a0000000-0000-0000-0000-000000000001',
                                                   'a0000000-0000-0000-0000-000000000002',
                                                   'a0000000-0000-0000-0000-000000000003',
                                                   'a0000000-0000-0000-0000-000000000004',
                                                   'a0000000-0000-0000-0000-000000000005');
DELETE FROM product        WHERE id            IN ('a0000000-0000-0000-0000-000000000001',
                                                   'a0000000-0000-0000-0000-000000000002',
                                                   'a0000000-0000-0000-0000-000000000003',
                                                   'a0000000-0000-0000-0000-000000000004',
                                                   'a0000000-0000-0000-0000-000000000005');

-- ---------------------------------------------------------------------
-- Family AP — "Apollo". Same five-stage flow as Phoenix.
-- Yields and cycle times differ so the two families are distinguishable
-- in output; MOQ and gross-die match Phoenix so they contend for the
-- SAME physical TSMC fab capacity in identical units.
-- ---------------------------------------------------------------------
INSERT INTO product
    (id, product_name, family_code, gross_die_per_wafer, cycle_time, buffer_qty,
     process, item_description, transit_time, moq, std_yield, is_inventory)
VALUES
    ('a0000000-0000-0000-0000-000000000001', 'AP-FAB',  'AP', 2094, 84, 14,
     'FAB',      'Apollo wafer fabrication',  3, 52350, 100.00, false),
    ('a0000000-0000-0000-0000-000000000002', 'AP-DIE',  'AP',    0,  0,  0,
     'Die Bank', 'Apollo die bank',           0,     0, 100.00, true),
    ('a0000000-0000-0000-0000-000000000003', 'AP-ASSY', 'AP',    0, 14,  0,
     'Assembly', 'Apollo assembly',           3,  2094,  99.00, false),
    ('a0000000-0000-0000-0000-000000000004', 'AP-FT',   'AP',    0,  7,  0,
     'FT',       'Apollo final test',         3,  2094,  92.00, false),
    ('a0000000-0000-0000-0000-000000000005', 'Apollo',  'AP',    0,  0, 14,
     'FG',       'Apollo finished good',      0,     0, 100.00, true);

-- Flow: child names its upstream parent. FAB is the root (parent NULL).
INSERT INTO product_flow (id, product_id, parent_product_id) VALUES
    ('f0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', NULL),
    ('f0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001'),
    ('f0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000002'),
    ('f0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000003'),
    ('f0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000004');

-- ---------------------------------------------------------------------
-- Shared vendor, independent per-product capacity — THE POINT OF THIS FIXTURE
--
-- `capacity` is one product's own weekly line capacity at this vendor, and
-- `allocation` is the percent of it committed — both scoped to this single
-- (vendor, product) pairing. Confirmed by the business owner (2026-08-16):
-- one product's capacity at a vendor never draws from or constrains another
-- product's capacity at that same vendor, even for the same process.
--
-- Two families "sharing" TSMC's fab is therefore expressed as two fully
-- independent rows, each free to run up to its own 100% ceiling — it is
-- NOT one physical 100-unit line split 50/50 between them. The values
-- below are historical (originally written to demonstrate a suspected
-- cross-product over-allocation defect that migration 008 established was
-- not a defect at all — see that migration and the post-load assertion
-- below, which no longer sums allocation across products).
-- ---------------------------------------------------------------------
INSERT INTO vendor_product (id, vendor_id, product_id, capacity, allocation, priority)
SELECT 'c0000000-0000-0000-0000-000000000001', v.id,
       'a0000000-0000-0000-0000-000000000001', 100, 50, 1
FROM vendor v WHERE v.name = 'TSMC';

-- Phoenix's own TSMC row ships from the RDS dump at allocation = 100.
-- Drop it to 50 so the two families share one fab honestly.
UPDATE vendor_product SET allocation = 50
WHERE product_id = '11111111-1111-1111-1111-111111111111';

-- ASE assembly and FT lines are likewise shared. Phoenix already holds
-- 60% of each from the RDS dump, so Apollo takes the remaining 40%.
INSERT INTO vendor_product (id, vendor_id, product_id, capacity, allocation, priority)
SELECT 'c0000000-0000-0000-0000-000000000002', v.id,
       'a0000000-0000-0000-0000-000000000003', 100000, 40, 2
FROM vendor v WHERE v.name = 'ASE';

INSERT INTO vendor_product (id, vendor_id, product_id, capacity, allocation, priority)
SELECT 'c0000000-0000-0000-0000-000000000003', v.id,
       'a0000000-0000-0000-0000-000000000004', 100000, 40, 2
FROM vendor v WHERE v.name = 'ASE';

-- ---------------------------------------------------------------------
-- Apollo demand
--   line 1: MOQ boundary — 52,351 FG units grosses up past one FAB MOQ
--           of 52,350, forcing a second minimum-order lot
--   line 2: ordinary line, comfortably inside capacity
--   line 3: past-due dock date (before the 2026-08-15 plan date)
--
-- requested_dock_date is the authoritative need-by date the planner reads
-- (migration 001 renamed requested__dock_date -> requested_dock_date and
-- made it NOT NULL; the planner core reads it via t_demand.request_date).
-- ---------------------------------------------------------------------
INSERT INTO demand (id, product_id, quantity_requested, request_date, requested_dock_date) VALUES
    ('d0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000005',
     52351, '2027-03-01', '2027-03-01'),
    ('d0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000005',
     40000, '2027-05-03', '2027-05-03'),
    ('d0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000005',
      3000, '2026-08-01', '2026-08-01');

-- ---------------------------------------------------------------------
-- Apollo WIP
--   lot 1: held — must appear in plan_wip_flush with included = false
--          and contribute ZERO supply. Phoenix has no held lot, so this
--          is the only row that exercises the hold path at all.
--   lot 2: normal usable WIP at Die Bank
--   lot 3: zero remaining quantity — excluded, drives an INFO message
-- ---------------------------------------------------------------------
INSERT INTO lot_table
    (id, lot_number, fab_lot_number, product_id, vendor_id,
     current_quantity, start_quantity, start_date, commit_date,
     current_stage, is_hold)
SELECT '10000000-0000-0000-0000-000000000001', 'AP0001.00', 'APF0001',
       'a0000000-0000-0000-0000-000000000002', v.id,
       40000, 40000, '2026-08-01', '2026-08-20', 'Die Bank', true
FROM vendor v WHERE v.name = 'TSMC';

INSERT INTO lot_table
    (id, lot_number, fab_lot_number, product_id, vendor_id,
     current_quantity, start_quantity, start_date, commit_date,
     current_stage, is_hold)
SELECT '10000000-0000-0000-0000-000000000002', 'AP0002.00', 'APF0002',
       'a0000000-0000-0000-0000-000000000002', v.id,
       25000, 25000, '2026-08-01', '2026-08-25', 'Die Bank', false
FROM vendor v WHERE v.name = 'TSMC';

INSERT INTO lot_table
    (id, lot_number, fab_lot_number, product_id, vendor_id,
     current_quantity, start_quantity, start_date, commit_date,
     current_stage, is_hold)
SELECT '10000000-0000-0000-0000-000000000003', 'AP0003.00', 'APF0003',
       'a0000000-0000-0000-0000-000000000004', v.id,
       0, 18000, '2026-07-01', '2026-08-05', 'WIP', false
FROM vendor v WHERE v.name = 'ASE';

COMMIT;

-- ---------------------------------------------------------------------
-- Post-load assertions. Fail loudly rather than seed a broken fixture.
-- ---------------------------------------------------------------------
DO $$
DECLARE
    v_fg      integer;
    v_ap_prod integer;
    v_over    text;
BEGIN
    SELECT count(*) INTO v_fg FROM fg_products();
    IF v_fg <> 2 THEN
        RAISE EXCEPTION 'expected 2 FG roots (Phoenix, Apollo), found %', v_fg;
    END IF;

    SELECT count(*) INTO v_ap_prod FROM product WHERE product_name LIKE 'AP-%' OR product_name = 'Apollo';
    IF v_ap_prod <> 5 THEN
        RAISE EXCEPTION 'expected 5 Apollo stage products, found %', v_ap_prod;
    END IF;

    -- Capacity and allocation are scoped per (vendor, product), never
    -- pooled across products at the same vendor — confirmed by the
    -- business owner (2026-08-16) and enforced by migration 008. So the
    -- only real ceiling is per row, which the vendor_product.allocation
    -- CHECK (<= 100) constraint already guards at insert time. This
    -- assertion checks that guard held for the fixture's own rows,
    -- instead of the old (incorrect) cross-product sum check.
    SELECT string_agg(t.vendor_name || ' / ' || t.product_name || ' = ' || t.allocation || '%', ', ')
      INTO v_over
    FROM (
        SELECT v.name AS vendor_name, p.product_name, vp.allocation
        FROM vendor_product vp
        JOIN vendor v  ON v.id = vp.vendor_id
        JOIN product p ON p.id = vp.product_id
        WHERE vp.allocation > 100
    ) t;
    IF v_over IS NOT NULL THEN
        RAISE EXCEPTION 'vendor_product rows exceeding their own 100%% ceiling: %', v_over;
    END IF;

    RAISE NOTICE 'fixture loaded: 2 families, no product over-allocated at its own vendor line';
END $$;
