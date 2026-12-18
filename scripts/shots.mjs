// First-screen screenshots, the two sizes a judge uses: desktop 1440 (Chromium) and iPhone 13 (WebKit).
//   node scripts/shots.mjs <base-url> <out-dir> [prefix] [light|dark]
// The last argument sets the browser colour scheme; the site follows it (prefers-color-scheme), so the README can show both.
// Start the app first (npm run build && npm run start). Shots are viewport-sized on purpose: the first screen is the pitch.
import { chromium, webkit, devices } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Button and heading names come from the English messages, so a copy change does not break the shots.
const en = JSON.parse(readFileSync(new URL("../messages/en.json", import.meta.url), "utf8"));

const [base = "http://127.0.0.1:3000", out = "shots", prefix = "shot", scheme = "light"] = process.argv.slice(2);
if (!["light", "dark"].includes(scheme)) throw new Error(`colour scheme must be light or dark, got ${scheme}`);
mkdirSync(out, { recursive: true });

const SETTLE_MS = 9000; // one full run of the hero / stage demo (see data/demo.json step timings) plus the stamp
const targets = [
  { name: "desktop", launch: () => chromium.launch(), context: { viewport: { width: 1440, height: 900 } } },
  { name: "iphone", launch: () => webkit.launch(), context: { ...devices["iPhone 13"] } },
];
const pages = [
  { name: "home", path: "/", wait: SETTLE_MS },
  { name: "stage", path: "/stage", play: true, wait: SETTLE_MS },
  { name: "try", path: "/try", wait: 500 },
  // The README phone shot: the manager's card after the guest message is sent (client-side walkthrough, nothing is stored).
  { name: "try-card", path: "/try", send: true, wait: 500 },
];

for (const target of targets) {
  const browser = await target.launch();
  const context = await browser.newContext({ ...target.context, colorScheme: scheme });
  for (const p of pages) {
    const page = await context.newPage();
    await page.goto(base + p.path, { waitUntil: "networkidle" });
    if (p.play) await page.locator("button:has(svg.lucide-play)").click();
    if (p.send) {
      await page.getByRole("button", { name: en.try.submit }).click();
      await page.getByRole("heading", { name: en.try.decide }).waitFor({ timeout: 20000 });
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    await page.waitForTimeout(p.wait);
    const file = join(out, `${prefix}-${p.name}-${target.name}.png`);
    await page.screenshot({ path: file });
    // WebKit can fail a full-page capture of a long page; the viewport shot above is the one the README uses.
    if (!p.name.startsWith("try"))
      await page.screenshot({ path: file.replace(".png", "-full.png"), fullPage: true }).catch((e) => console.error(`${file}: full page skipped (${e.message.split("\n")[0]})`));
    console.log(file);
    await page.close();
  }
  await browser.close();
}
