import { defineConfig } from "vitest/config"
import tsconfigPaths from "vite-tsconfig-paths"
import path from "node:path"

// Integration tests: real Postgres via TEST_DATABASE_URL, Node environment,
// run serially (shared connection pool / shared fixture rows).
export default defineConfig({
  plugins: [tsconfigPaths()],
  resolve: {
    alias: {
      "server-only": path.resolve(__dirname, "tests/stubs/server-only.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["**/*.integration.test.ts"],
    exclude: ["node_modules", ".next"],
    fileParallelism: false,
    setupFiles: ["./tests/integration/setup.ts"],
  },
})
