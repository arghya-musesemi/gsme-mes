#!/usr/bin/env node
// Migration runner. Transactional, checksum-tracked, advisory-locked.
// Refuses to run against gsme_db (production) unless MES_ALLOW_PRODUCTION=true.
//
// Usage:
//   node scripts/migrate.mjs [--reset]
//
// --reset is a local-iteration escape hatch: drops schema_migration bookkeeping
// so migrations can be edited and rerun. Refuses unless the target database
// name looks like a test database (not gsme_db).

import nextEnv from "@next/env"
const { loadEnvConfig } = nextEnv
import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import pg from "pg"

loadEnvConfig(process.cwd())

const { Pool } = pg
const MIGRATIONS_DIR = path.join(process.cwd(), "db", "migrations")
const ADVISORY_LOCK_KEY = "phoenix_mes_migrations"

function resolveUrl() {
  const url = process.env.MES_DATABASE_URL || process.env.TEST_DATABASE_URL || process.env.DATABASE_URL
  if (!url) throw new Error("No database URL configured (MES_DATABASE_URL / TEST_DATABASE_URL / DATABASE_URL)")
  const database = new URL(url).pathname.replace(/^\//, "")
  if (database === "gsme_db" && process.env.MES_ALLOW_PRODUCTION !== "true") {
    throw new Error("Refusing to run migrations against gsme_db without MES_ALLOW_PRODUCTION=true")
  }
  return { url, database }
}

function checksum(sql) {
  return createHash("sha256").update(sql).digest("hex")
}

async function ensureBookkeeping(client) {
  await client.query(`
    create table if not exists public.schema_migration (
      version text primary key,
      checksum text not null,
      applied_at timestamptz not null default now()
    )
  `)
}

async function main() {
  const reset = process.argv.includes("--reset")
  const { url, database } = resolveUrl()
  const pool = new Pool({ connectionString: url })
  const client = await pool.connect()

  try {
    await client.query(`select pg_advisory_lock(hashtext($1))`, [ADVISORY_LOCK_KEY])

    if (reset) {
      if (database === "gsme_db") throw new Error("--reset refused against gsme_db")
      console.log(`[migrate] --reset: dropping schema_migration bookkeeping in ${database}`)
      await client.query(`drop table if exists public.schema_migration`)
    }

    await ensureBookkeeping(client)

    const files = readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort()

    const { rows: applied } = await client.query(`select version, checksum from public.schema_migration`)
    const appliedMap = new Map(applied.map((r) => [r.version, r.checksum]))

    for (const file of files) {
      const version = file.replace(/\.sql$/, "")
      const sql = readFileSync(path.join(MIGRATIONS_DIR, file), "utf8")
      const sum = checksum(sql)

      if (appliedMap.has(version)) {
        if (appliedMap.get(version) !== sum) {
          throw new Error(`Checksum mismatch for applied migration ${version}. History altered — refusing to continue.`)
        }
        continue
      }

      console.log(`[migrate] applying ${version}`)
      await client.query("begin")
      try {
        await client.query(sql)
        await client.query(
          `insert into public.schema_migration (version, checksum) values ($1, $2)`,
          [version, sum],
        )
        await client.query("commit")
        console.log(`[migrate] applied ${version}`)
      } catch (err) {
        await client.query("rollback")
        throw new Error(`Migration ${version} failed: ${err.message}`)
      }
    }

    console.log(`[migrate] up to date (${database})`)
  } finally {
    await client.query(`select pg_advisory_unlock(hashtext($1))`, [ADVISORY_LOCK_KEY])
    client.release()
    await pool.end()
  }
}

main().catch((err) => {
  console.error(`[migrate] ${err.message}`)
  process.exit(1)
})
