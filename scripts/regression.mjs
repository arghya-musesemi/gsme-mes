#!/usr/bin/env node
// Planner regression gate (blueprint Task 13 / M2 exit evidence).
// Applies db/fixtures/regression.sql (idempotent, refuses gsme_db), then runs
// execute_mes_plan over the Phoenix-only fixture and asserts the reviewed
// golden metrics: 25/25 validation checks, 139 demand lines, 1,859,000 demand
// quantity, unique lot numbers, 17 positive-quantity lots, and 521,705 WIP
// flush FG equivalent (see design.md "Planner regression").
//
// Usage:
//   node scripts/regression.mjs

import nextEnv from "@next/env"
const { loadEnvConfig } = nextEnv
import { execFileSync } from "node:child_process"
import path from "node:path"
import pg from "pg"

loadEnvConfig(process.cwd())

const { Pool } = pg
const PHOENIX_FG_ID = "55555555-5555-5555-5555-555555555555"

function resolveUrl() {
  const url = process.env.MES_DATABASE_URL || process.env.TEST_DATABASE_URL || process.env.DATABASE_URL
  if (!url) throw new Error("No database URL configured (MES_DATABASE_URL / TEST_DATABASE_URL / DATABASE_URL)")
  const database = new URL(url).pathname.replace(/^\//, "")
  if (database === "gsme_db") {
    throw new Error("Refusing to run the regression fixture against gsme_db (production).")
  }
  return url
}

function assertEqual(label, actual, expected) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`)
  }
  console.log(`[regression] ok: ${label} = ${actual}`)
}

async function main() {
  const url = resolveUrl()
  const pool = new Pool({ connectionString: url })

  // The fixture uses \set/\gexec-adjacent psql meta-commands (see its header
  // comment), so it must run through psql, not pg.Pool.query().
  console.log("[regression] applying db/fixtures/regression.sql")
  execFileSync(
    "psql",
    [url, "-v", "ON_ERROR_STOP=1", "-f", path.join(process.cwd(), "db", "fixtures", "regression.sql")],
    { stdio: "inherit" },
  )

  console.log("[regression] running execute_mes_plan over the Phoenix-only fixture")
  const { rows } = await pool.query(
    `call execute_mes_plan(NULL, 'regression gate', '2026-08-15', ARRAY[$1]::uuid[], 52, 'fg_stock', 'percent', 1.0, 1.0)`,
    [PHOENIX_FG_ID],
  )
  const runId = rows[0].p_run_id

  try {
    const status = await pool.query(`select status from plan_run where run_id = $1`, [runId])
    if (!["COMPLETE", "NEEDS_REVIEW"].includes(status.rows[0].status)) {
      throw new Error(`run ${runId} finished with unexpected status ${status.rows[0].status}`)
    }
    console.log(`[regression] run ${runId} finished ${status.rows[0].status}`)

    const validation = await pool.query(
      `select count(*) as total, count(*) filter (where passed) as passed from plan_validation where run_id = $1`,
      [runId],
    )
    assertEqual("validation checks total", Number(validation.rows[0].total), 25)
    assertEqual("validation checks passed", Number(validation.rows[0].passed), 25)

    const demandLines = await pool.query(
      `select count(*) as n, coalesce(sum(quantity_requested), 0) as qty
       from demand where product_id in (select product_id from plan_stage_model where run_id = $1)`,
      [runId],
    )
    assertEqual("Phoenix demand lines", Number(demandLines.rows[0].n), 139)
    assertEqual("Phoenix demand quantity", Number(demandLines.rows[0].qty), 1_859_000)

    const dupes = await pool.query(
      `select count(*) as n from (select lot_number from lot_table group by lot_number having count(*) > 1) d`,
    )
    assertEqual("duplicate lot_number groups", Number(dupes.rows[0].n), 0)

    const positiveLots = await pool.query(
      `select count(*) as n from lot_table lt
       join product p on p.id = lt.product_id
       where p.family_code = 'PH' and lt.current_quantity > 0`,
    )
    assertEqual("Phoenix positive-quantity lots", Number(positiveLots.rows[0].n), 17)

    const wipFlush = await pool.query(
      `select coalesce(sum(fg_equiv_qty), 0) as qty from plan_wip_flush where run_id = $1 and included = true`,
      [runId],
    )
    assertEqual("WIP flush FG equivalent", Number(wipFlush.rows[0].qty), 521_705)

    console.log("[regression] all golden metrics match — PASS")
  } finally {
    await pool.query(`delete from plan_run where run_id = $1`, [runId])
    await pool.end()
  }
}

main().catch((err) => {
  console.error(`[regression] FAIL: ${err.message}`)
  process.exit(1)
})
