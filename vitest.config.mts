import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  // NOD_LIVE=1 runs the live Kipps checks (tests/live, need KIPPS_API_KEY): `npm run kipps:contacts-live`.
  // NOD_SUITE=1 runs the offline scenario suite (tests/scenarios) instead of the unit tests: `npm run suite`.
  test: { include: [process.env.NOD_LIVE ? "tests/live/**/*.live.test.ts" : process.env.NOD_SUITE ? "tests/scenarios/**/*.test.ts" : "tests/unit/**/*.test.ts"], environment: "node" },
});
