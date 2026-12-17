import { defineConfig, devices } from "@playwright/test";

// The two views a judge uses: a phone (WebKit, iPhone 13) and a laptop (Chromium, 1440 wide).
// Tests run against the production build: `npm run build && npm run e2e`.
const PORT = Number(process.env.E2E_PORT ?? 4317);
const BASE = `http://127.0.0.1:${PORT}`;

/** Test values for the server the e2e suite starts: a throwaway data folder, no managers, no Kipps key (nothing is sent). */
export const E2E_ENV = {
  NOD_FN_SECRET: "fn-secret-for-e2e-only-abcdefghijklmnopq",
  NOD_LINK_SECRET: "link-secret-for-e2e-only-abcdefghijklmnop",
  NOD_ADMIN_TOKEN: "admin-token-for-e2e-only-abcdefghijklmn",
  NOD_DATA_DIR: "test-results/e2e-data",
  NOD_PUBLIC_URL: BASE,
  NOD_MANAGERS: "[]",
};

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: BASE, trace: "retain-on-failure" },
  projects: [
    { name: "webkit-iphone13", use: { ...devices["iPhone 13"] } },
    { name: "chromium-1440", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    // A fresh data folder each run: judge stays from an earlier run would fill the upgrade rooms.
    command: `rm -rf ${E2E_ENV.NOD_DATA_DIR} && npm run start -- -p ${PORT} -H 127.0.0.1`,
    url: BASE,
    reuseExistingServer: false,
    env: E2E_ENV,
    timeout: 120_000,
  },
});
