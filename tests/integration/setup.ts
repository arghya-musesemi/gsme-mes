import { config } from "dotenv"
import path from "node:path"

// @next/env's loadEnvConfig deliberately excludes .env.local when
// NODE_ENV=test (Vitest's default) — by Next.js's own design, so test runs
// don't depend on untracked local overrides. That's the right behavior for
// application code; test setup still needs the real TEST_DATABASE_URL from
// .env.local, so read it directly instead of fighting the framework.
config({ path: path.resolve(process.cwd(), ".env.local") })

// Refuse to run against anything that isn't an explicit test database.
// Mirrors scripts/migrate.mjs's guard — integration tests write and delete
// rows, so this check is load-bearing, not decorative.
const url = process.env.TEST_DATABASE_URL || process.env.MES_DATABASE_URL
if (!url) {
  throw new Error("TEST_DATABASE_URL is required for integration tests.")
}
if (url === process.env.DATABASE_URL) {
  throw new Error("TEST_DATABASE_URL must not equal DATABASE_URL.")
}
const database = new URL(url).pathname.replace(/^\//, "")
if (database === "gsme_db") {
  throw new Error("Refusing to run integration tests against gsme_db (production).")
}

process.env.MES_DATABASE_URL = url
