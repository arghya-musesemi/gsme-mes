import "server-only"
import { Pool, type PoolClient, type QueryResultRow } from "pg"
import { env } from "./env"

// Module-scope pool, reused across route invocations (Vercel Fluid Compute /
// Node runtime keeps the module warm between requests on the same instance).
// See backend-architecture / phase-1 blueprint §11.1.
const globalForPool = globalThis as unknown as { mesPool?: Pool }

export const pool: Pool =
  globalForPool.mesPool ??
  new Pool({
    connectionString: env.databaseUrl,
    max: env.poolMax,
    connectionTimeoutMillis: env.connectionTimeoutMs,
    idleTimeoutMillis: env.idleTimeoutMs,
  })

if (process.env.NODE_ENV !== "production") {
  globalForPool.mesPool = pool
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await pool.query<T>(text, params)
  return result.rows
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await query<T>(text, params)
  return rows[0] ?? null
}

/** Run a callback inside a transaction. Rolls back on any thrown error. */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    const result = await fn(client)
    await client.query("COMMIT")
    return result
  } catch (err) {
    await client.query("ROLLBACK")
    throw err
  } finally {
    client.release()
  }
}
