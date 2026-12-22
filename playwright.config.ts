import { defineConfig, devices } from "@playwright/test";

// The two views a judge uses: a phone (WebKit, iPhone 13) and a laptop (Chromium, 1440 wide).
// Tests run against the production build: `npm run build && npm run e2e`.
const PORT = Number(process.env.E2E_PORT ?? 4317);
const BASE = `http://127.0.0.1:${PORT}`;
/** Everything one run writes. Named by port, so runs on different ports (E2E_PORT) can go side by side. */
const OUT = `test-results/${PORT}`;

/** Test values for the server the e2e suite starts: a throwaway data folder, no managers, no Kipps key (nothing is sent). */
export const E2E_ENV = {
  NOD_FN_SECRET: "fn-secret-for-e2e-only-abcdefghijklmnopq",
  NOD_LINK_SECRET: "link-secret-for-e2e-only-abcdefghijklmnop",
  NOD_ADMIN_TOKEN: "admin-token-for-e2e-only-abcdefghijklmn",
  NOD_DATA_DIR: `${OUT}/data`,
  NOD_PUBLIC_URL: BASE,
  NOD_MANAGERS: "[]",
};

/** A second server with the chat address set, for the judge chat link and QR (fictional 555-01xx number, built so no
 *  phone-shaped literal sits in git; D-N11). The first server keeps the default: no number, no chat link. */
export const CHAT_PORT = PORT + 1;
export const CHAT_BASE = `http://127.0.0.1:${CHAT_PORT}`;
export const CHAT_NUMBER = ["1", "555", "0100", "000"].join("");
const CHAT_ENV = { ...E2E_ENV, NOD_DATA_DIR: `${OUT}/data-chat`, NOD_PUBLIC_URL: CHAT_BASE, NOD_WA_NUMBER: CHAT_NUMBER };

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: `${OUT}/traces`,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: BASE, trace: "retain-on-failure" },
  projects: [
    { name: "webkit-iphone13", use: { ...devices["iPhone 13"] } },
    { name: "chromium-1440", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: [
    {
      // A fresh data folder each run: judge stays from an earlier run would fill the upgrade rooms.
      command: `rm -rf ${E2E_ENV.NOD_DATA_DIR} && npm run start -- -p ${PORT} -H 127.0.0.1`,
      url: BASE,
      reuseExistingServer: false,
      env: E2E_ENV,
      timeout: 120_000,
    },
    {
      command: `rm -rf ${CHAT_ENV.NOD_DATA_DIR} && npm run start -- -p ${CHAT_PORT} -H 127.0.0.1`,
      url: CHAT_BASE,
      reuseExistingServer: false,
      env: CHAT_ENV,
      timeout: 120_000,
    },
  ],
});
