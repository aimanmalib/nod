// Renders the share card and the home-screen icon from the /share-card page, so they always match tokens and copy.
//   npm run build && npm run start   (in another terminal)
//   npm run og [-- http://127.0.0.1:3000]
// Share cards over ~300 KB are dropped by some chat apps: the script fails if og.png is larger.
import { chromium } from "@playwright/test";
import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const base = process.argv[2] ?? "http://127.0.0.1:3000";
const OG_MAX_BYTES = 300 * 1024;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 1 });
await page.goto(`${base}/share-card`, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
const card = join(root, "public", "og.png");
await page.locator("[data-og=card]").screenshot({ path: card });
await page.locator("[data-og=icon]").screenshot({ path: join(root, "app", "apple-icon.png") });
await browser.close();

const bytes = statSync(card).size;
console.log(`public/og.png ${Math.round(bytes / 1024)} KB, app/apple-icon.png written`);
if (bytes > OG_MAX_BYTES) {
  console.error(`og.png is over ${OG_MAX_BYTES / 1024} KB`);
  process.exit(1);
}
