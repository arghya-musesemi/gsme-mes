import "server-only"

/**
 * Validated server-side configuration. Never import this from a client component.
 *
 * Connection selection is deliberately explicit. `.env.local` currently holds a
 * DATABASE_URL pointing at production RDS as a broad owner role, so the app
 * resolves its connection in this order and refuses production unless someone
 * opts in on purpose:
 *
 *   MES_DATABASE_URL  -> TEST_DATABASE_URL  -> DATABASE_URL
 *
 * A resolved database named `gsme_db` is rejected unless MES_ALLOW_PRODUCTION=true.
 */

function required(name: string): string {
  const value = process.env[name]
  if (!value || value.trim() === "") {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

function intInRange(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name]
  if (raw === undefined || raw.trim() === "") return fallback
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}, got: ${raw}`)
  }
  return parsed
}

function resolveDatabaseUrl(): string {
  const url =
    process.env.MES_DATABASE_URL?.trim() ||
    process.env.TEST_DATABASE_URL?.trim() ||
    required("DATABASE_URL")

  let database: string
  try {
    database = new URL(url).pathname.replace(/^\//, "")
  } catch {
    throw new Error("Database URL is not a valid connection string")
  }

  if (database === "gsme_db" && process.env.MES_ALLOW_PRODUCTION !== "true") {
    throw new Error(
      "Refusing to connect to production database `gsme_db`. " +
        "Set MES_DATABASE_URL to a non-production database, " +
        "or set MES_ALLOW_PRODUCTION=true if this is intentional.",
    )
  }

  return url
}

export const env = {
  databaseUrl: resolveDatabaseUrl(),
  poolMax: intInRange("DATABASE_POOL_MAX", 3, 1, 20),
  connectionTimeoutMs: intInRange("DATABASE_CONNECTION_TIMEOUT_MS", 10_000, 1_000, 60_000),
  idleTimeoutMs: intInRange("DATABASE_IDLE_TIMEOUT_MS", 30_000, 1_000, 300_000),
  planMaxDurationSeconds: intInRange("PLAN_MAX_DURATION_SECONDS", 60, 10, 300),
} as const

/** Database name, for display. Never exposes credentials. */
export function databaseLabel(): string {
  return new URL(env.databaseUrl).pathname.replace(/^\//, "")
}
