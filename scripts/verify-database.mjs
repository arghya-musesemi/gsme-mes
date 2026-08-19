#!/usr/bin/env node
// Post-migration schema verification. Read-only. Refuses gsme_db like every
// other script in this repo. Run after scripts/migrate.mjs to confirm the
// invariants the blueprint depends on actually hold.

import { config as loadDotenv } from "dotenv"
import path from "node:path"
import pg from "pg"

loadDotenv({ path: path.resolve(process.cwd(), ".env.local") })

const { Pool } = pg

function resolveUrl() {
  const url = process.env.MES_DATABASE_URL || process.env.TEST_DATABASE_URL || process.env.DATABASE_URL
  if (!url) throw new Error("No database URL configured")
  const database = new URL(url).pathname.replace(/^\//, "")
  if (database === "gsme_db" && process.env.MES_ALLOW_PRODUCTION !== "true") {
    throw new Error("Refusing to verify against gsme_db without MES_ALLOW_PRODUCTION=true")
  }
  return { url, database }
}

const checks = []
function check(name, fn) {
  checks.push({ name, fn })
}

check("schema_migration exists and has applied rows", async (c) => {
  const { rows } = await c.query(`select count(*) as n from public.schema_migration`)
  if (Number(rows[0].n) < 1) throw new Error("no migrations recorded")
})

check("demand.requested_dock_date is NOT NULL with no nulls", async (c) => {
  const { rows: cols } = await c.query(
    `select is_nullable from information_schema.columns where table_name='demand' and column_name='requested_dock_date'`,
  )
  if (cols[0]?.is_nullable !== "NO") throw new Error("requested_dock_date is nullable")
  const { rows } = await c.query(`select count(*) as n from demand where requested_dock_date is null`)
  if (Number(rows[0].n) > 0) throw new Error(`${rows[0].n} demand rows have a null dock date`)
})

check("lot_table.lot_number is unique and non-empty", async (c) => {
  const { rows: dupes } = await c.query(
    `select lot_number from lot_table group by lot_number having count(*) > 1`,
  )
  if (dupes.length > 0) throw new Error(`${dupes.length} duplicate lot_number values`)
  const { rows: blanks } = await c.query(
    `select count(*) as n from lot_table where lot_number is null or btrim(lot_number) = ''`,
  )
  if (Number(blanks[0].n) > 0) throw new Error(`${blanks[0].n} blank lot numbers`)
})

check("every product has a family_code", async (c) => {
  const { rows } = await c.query(`select count(*) as n from product where family_code is null or btrim(family_code) = ''`)
  if (Number(rows[0].n) > 0) throw new Error(`${rows[0].n} products missing family_code`)
})

check("execute_mes_plan is the only application-facing planner entry point", async (c) => {
  const { rows } = await c.query(
    `select proname from pg_proc where proname in ('execute_mes_plan', 'generate_build_plan_core', 'generate_build_plan')`,
  )
  const names = rows.map((r) => r.proname)
  if (!names.includes("execute_mes_plan")) throw new Error("execute_mes_plan is missing")
  if (!names.includes("generate_build_plan_core")) throw new Error("generate_build_plan_core is missing")
  if (names.includes("generate_build_plan")) throw new Error("legacy generate_build_plan overloads still exist")
})

check("plan_run allows at most one released run", async (c) => {
  const { rows } = await c.query(`select count(*) as n from plan_run where released_at is not null`)
  if (Number(rows[0].n) > 1) throw new Error(`${rows[0].n} runs are released simultaneously`)
})

check("plan_validation and plan_run.status constraint exist", async (c) => {
  const { rows } = await c.query(`select to_regclass('public.plan_validation') as t`)
  if (!rows[0].t) throw new Error("plan_validation table is missing")
  const { rows: con } = await c.query(
    `select 1 from pg_constraint where conname = 'plan_run_status_check'`,
  )
  if (con.length === 0) throw new Error("plan_run_status_check constraint is missing")
})

async function main() {
  const { url, database } = resolveUrl()
  const pool = new Pool({ connectionString: url })
  const client = await pool.connect()
  let failed = 0

  console.log(`[db:verify] checking ${database}`)
  for (const { name, fn } of checks) {
    try {
      await fn(client)
      console.log(`  ok   ${name}`)
    } catch (err) {
      failed++
      console.error(`  FAIL ${name}: ${err.message}`)
    }
  }

  client.release()
  await pool.end()

  if (failed > 0) {
    console.error(`[db:verify] ${failed} check(s) failed`)
    process.exit(1)
  }
  console.log(`[db:verify] all ${checks.length} checks passed`)
}

main().catch((err) => {
  console.error(`[db:verify] ${err.message}`)
  process.exit(1)
})
