import { defineConfig } from "@playwright/test";

/**
 * Mobile overflow sweep against a throwaway local database (see e2e/README.md). Nothing here touches Neon,
 * AI providers or payment providers: the dev server gets a local DATABASE_URL, a test AUTH_SECRET and dummy keys.
 */
const PORT = 3100;
const LOCAL_DB = process.env.E2E_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5433/postgres?sslmode=disable";

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.spec\.ts/,
  timeout: 900_000,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, channel: process.env.E2E_BROWSER_CHANNEL ?? "chrome" },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: true,
    timeout: 180_000,
    env: {
      DATABASE_URL: LOCAL_DB,
      DIRECT_URL: LOCAL_DB,
      PG_POOL_MAX: "1",
      AUTH_SECRET: "e2e-test-secret-not-for-production",
      APP_URL: `http://localhost:${PORT}`,
      ANTHROPIC_API_KEY: "dummy",
      OPENAI_API_KEY: "",
      BLOB_READ_WRITE_TOKEN: "",
    },
  },
});
