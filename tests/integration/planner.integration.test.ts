import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { pool } from "@/lib/server/db"

// Codifies the manual verification performed on gsme_mes_local while
// building migration 004. Runs against the seeded fixture
// (db/fixtures/regression.sql) — Phoenix's FG root id is fixed by that
// fixture and by the original RDS seed data.
const PHOENIX_FG_ID = "55555555-5555-5555-5555-555555555555"
const APOLLO_HELD_LOT = "AP0001.00"

let phoenixRunId: number

async function callExecuteMesPlan(familyIds: string[] | null, label: string): Promise<number> {
  const { rows } = await pool.query<{ p_run_id: number }>(
    `call execute_mes_plan(NULL, $1, '2026-08-15', $2::uuid[], 52, 'fg_stock', 'percent', 1.0, 1.0)`,
    [label, familyIds],
  )
  return rows[0].p_run_id
}

describe("execute_mes_plan", () => {
  beforeAll(async () => {
    phoenixRunId = await callExecuteMesPlan([PHOENIX_FG_ID], "integration test: phoenix only")
  })

  afterAll(async () => {
    await pool.query(`delete from plan_run where run_id = $1`, [phoenixRunId])
  })

  it("completes with a real status, not RUNNING", async () => {
    const { rows } = await pool.query<{ status: string }>(
      `select status from plan_run where run_id = $1`,
      [phoenixRunId],
    )
    expect(["COMPLETE", "NEEDS_REVIEW"]).toContain(rows[0].status)
  })

  it("persists all 25 validation checks and none fail", async () => {
    const { rows } = await pool.query<{ total: string; passed: string }>(
      `select count(*) as total, count(*) filter (where passed) as passed
       from plan_validation where run_id = $1`,
      [phoenixRunId],
    )
    expect(Number(rows[0].total)).toBe(25)
    expect(Number(rows[0].passed)).toBe(25)
  })

  it("stores the selected finished-good ids in params", async () => {
    const { rows } = await pool.query<{ ids: string[] }>(
      `select params->'finished_good_product_ids' as ids from plan_run where run_id = $1`,
      [phoenixRunId],
    )
    const ids = JSON.parse(JSON.stringify(rows[0].ids))
    expect(ids).toEqual([PHOENIX_FG_ID])
  })

  it("rejects a p_run_id that is not null", async () => {
    await expect(
      pool.query(`call execute_mes_plan(999999, 'bad', '2026-08-15', NULL, 52, 'fg_stock', 'percent', 1.0, 1.0)`),
    ).rejects.toThrow(/p_run_id must be null/)
  })

  it("rejects an out-of-range horizon", async () => {
    await expect(
      pool.query(`call execute_mes_plan(NULL, 'bad horizon', '2026-08-15', NULL, 3, 'fg_stock', 'percent', 1.0, 1.0)`),
    ).rejects.toThrow(/horizon must be/)
  })

  it("rejects a product id that is not a finished-good root", async () => {
    await expect(
      pool.query(
        `call execute_mes_plan(NULL, 'bad fg', '2026-08-15', ARRAY['00000000-0000-0000-0000-000000000000']::uuid[], 52, 'fg_stock', 'percent', 1.0, 1.0)`,
      ),
    ).rejects.toThrow(/finished-good root/)
  })

  it("leaves no orphaned RUNNING row after a rejected call", async () => {
    const before = await pool.query(`select count(*) as n from plan_run where status = 'RUNNING'`)
    await pool
      .query(`call execute_mes_plan(NULL, 'orphan check', '2026-08-15', NULL, 3, 'fg_stock', 'percent', 1.0, 1.0)`)
      .catch(() => {})
    const after = await pool.query(`select count(*) as n from plan_run where status = 'RUNNING'`)
    expect(after.rows[0].n).toBe(before.rows[0].n)
  })
})

describe("held lot exclusion", () => {
  let apolloRunId: number

  beforeAll(async () => {
    apolloRunId = await callExecuteMesPlan(
      ["a0000000-0000-0000-0000-000000000005"],
      "integration test: apollo held lot",
    )
  })

  afterAll(async () => {
    await pool.query(`delete from plan_run where run_id = $1`, [apolloRunId])
  })

  it("excludes the held fixture lot with reason 'lot on hold'", async () => {
    const { rows } = await pool.query<{ included: boolean; exclude_reason: string }>(
      `select included, exclude_reason from plan_wip_flush where run_id = $1 and lot_number = $2`,
      [apolloRunId, APOLLO_HELD_LOT],
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].included).toBe(false)
    expect(rows[0].exclude_reason).toBe("lot on hold")
  })
})

describe("duplicate lot number enforcement", () => {
  it("the unique constraint rejects a duplicate lot_number insert", async () => {
    const { rows } = await pool.query<{ product_id: string }>(`select product_id from lot_table limit 1`)
    await expect(
      pool.query(
        `insert into lot_table (lot_number, product_id, current_quantity, start_quantity, is_hold)
         select lot_number, $1, 1, 1, false from lot_table limit 1`,
        [rows[0].product_id],
      ),
    ).rejects.toThrow(/lot_table_lot_number_unique/)
  })
})

describe("cross-product vendor capacity (migration 008)", () => {
  it("does not reject a second product's allocation at a fully-committed vendor line", async () => {
    // ASE already carries PH-ASSY 60% + PH-FT 60% from the seed data — well
    // past any hypothetical shared-line ceiling. A fresh pairing must still
    // be accepted, because capacity is scoped per product (2026-08-16).
    const vendor = await pool.query<{ id: string }>(`select id from vendor where name = 'ASE'`)
    const product = await pool.query<{ id: string }>(
      `select id from product where product_name = 'PH-DIE'`,
    )
    const { rows } = await pool.query<{ id: string }>(
      `insert into vendor_product (vendor_id, product_id, capacity, allocation, priority)
       values ($1, $2, 10, 100, 9) returning id`,
      [vendor.rows[0].id, product.rows[0].id],
    )
    await pool.query(`delete from vendor_product where id = $1`, [rows[0].id])
    expect(rows).toHaveLength(1)
  })
})
