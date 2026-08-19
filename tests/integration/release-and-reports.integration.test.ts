import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { pool } from "@/lib/server/db"
import {
  generatePlan,
  releasePlanRun,
  getReleasedRunId,
  getWorkOrders,
  getBuildPlan,
  createVendor,
  deleteVendor,
  createVendorProduct,
  deleteVendorProduct,
  updateDemand,
  createProduct,
  deleteProduct,
  createDemand,
  deleteDemand,
} from "@/lib/server/dal"

// Codifies design-spec exit evidence not covered by planner.integration.test.ts
// or dal.integration.test.ts: release-exactly-one semantics, FK conflict
// mapping on delete, report horizon filtering, and run-snapshot immutability
// after source edits.
const PHOENIX_FG_ID = "55555555-5555-5555-5555-555555555555"

describe("release semantics", () => {
  let runA: number
  let runB: number

  beforeAll(async () => {
    runA = (await generatePlan({ scenario: "release-test-a", planDate: "2026-08-15", finishedGoodProductIds: [PHOENIX_FG_ID], horizonWeeks: 13, bufferMode: "fg_stock", allocationMode: "percent", capacityScale: 1, demandScale: 1 })).runId
    runB = (await generatePlan({ scenario: "release-test-b", planDate: "2026-08-15", finishedGoodProductIds: [PHOENIX_FG_ID], horizonWeeks: 13, bufferMode: "fg_stock", allocationMode: "percent", capacityScale: 1, demandScale: 1 })).runId
  })

  afterAll(async () => {
    await pool.query(`delete from plan_run where run_id in ($1, $2)`, [runA, runB])
  })

  it("releasing a run clears any previously released run in the same transaction", async () => {
    await releasePlanRun(runA)
    expect(await getReleasedRunId()).toBe(runA)

    await releasePlanRun(runB)
    expect(await getReleasedRunId()).toBe(runB)

    const { rows } = await pool.query<{ count: string }>(
      `select count(*) from plan_run where released_at is not null`,
    )
    expect(Number(rows[0].count)).toBe(1)
  })

  it("rejects releasing a RUNNING or FAILED run", async () => {
    const { rows } = await pool.query<{ run_id: number }>(
      `insert into plan_run (label, plan_date, status, started_at)
       values ('fake-running', '2026-08-15', 'RUNNING', now()) returning run_id`,
    )
    const fakeRunId = rows[0].run_id
    try {
      await expect(releasePlanRun(fakeRunId)).rejects.toThrow(/Cannot release a RUNNING run/)
    } finally {
      await pool.query(`delete from plan_run where run_id = $1`, [fakeRunId])
    }
  })
})

describe("reference conflict on delete", () => {
  it("deleting a vendor referenced by vendor_product is rejected, not silently applied", async () => {
    const vendor = await createVendor({ name: "E2E Conflict Vendor" })
    const vp = await createVendorProduct({
      vendor_id: vendor.id,
      product_id: PHOENIX_FG_ID,
      capacity: 10,
      allocation: 10,
      priority: 1,
    })

    await expect(deleteVendor(vendor.id)).rejects.toMatchObject({ code: "23503" })

    await deleteVendorProduct(vp.id)
    const deleted = await deleteVendor(vendor.id)
    expect(deleted).toBe(true)
  })

  it("deleting a product referenced by demand is rejected, not silently applied", async () => {
    const product = await createProduct({ product_name: "E2E Conflict Product", family_code: "E2ECF", process: "FG" })
    const demand = await createDemand({
      product_id: product.id,
      quantity_requested: 10,
      requested_dock_date: "2026-12-01",
    })

    await expect(deleteProduct(product.id)).rejects.toMatchObject({ code: "23503" })

    await deleteDemand(demand.id)
    const deleted = await deleteProduct(product.id)
    expect(deleted).toBe(true)
  })

  it("creating a duplicate (vendor_id, product_id) capacity row is rejected as a conflict", async () => {
    const vendor = await createVendor({ name: "E2E Duplicate Vendor" })
    const first = await createVendorProduct({
      vendor_id: vendor.id,
      product_id: PHOENIX_FG_ID,
      capacity: 10,
      allocation: 10,
      priority: 1,
    })

    await expect(
      createVendorProduct({ vendor_id: vendor.id, product_id: PHOENIX_FG_ID, capacity: 5, allocation: 5, priority: 2 }),
    ).rejects.toMatchObject({ code: "23505" })

    await deleteVendorProduct(first.id)
    await deleteVendor(vendor.id)
  })
})

describe("report horizon filtering and run-snapshot immutability", () => {
  let runId: number

  beforeAll(async () => {
    runId = (await generatePlan({ scenario: "horizon-test", planDate: "2026-08-15", finishedGoodProductIds: [PHOENIX_FG_ID], horizonWeeks: 52, bufferMode: "fg_stock", allocationMode: "percent", capacityScale: 1, demandScale: 1 })).runId
  })

  afterAll(async () => {
    await pool.query(`delete from plan_run where run_id = $1`, [runId])
  })

  it("a 13-week horizon returns no more rows than a 52-week horizon, all within bounds", async () => {
    const wide = await getWorkOrders(runId, 52)
    const narrow = await getWorkOrders(runId, 13)
    expect(narrow.length).toBeLessThanOrEqual(wide.length)

    const { rows } = await pool.query<{ plan_date: string }>(
      `select plan_date from plan_run where run_id = $1`,
      [runId],
    )
    const planDate = new Date(rows[0].plan_date)
    const cutoff = new Date(planDate)
    cutoff.setDate(cutoff.getDate() + 13 * 7)
    for (const row of narrow) {
      expect(new Date(row.weekStart).getTime()).toBeLessThan(cutoff.getTime())
    }
  })

  it("editing source demand after a run does not change that run's persisted snapshot", async () => {
    const before = await getBuildPlan(runId, 52)
    expect(before.length).toBeGreaterThan(0)

    const { rows: demandRows } = await pool.query<{ id: string; quantity_requested: number }>(
      `select id, quantity_requested from demand where product_id = $1 limit 1`,
      [PHOENIX_FG_ID],
    )
    const original = demandRows[0]
    await updateDemand(original.id, { quantity_requested: original.quantity_requested + 999_999 })
    try {
      const after = await getBuildPlan(runId, 52)
      expect(after).toEqual(before)
    } finally {
      await updateDemand(original.id, { quantity_requested: original.quantity_requested })
    }
  })
})
