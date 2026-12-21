// Frames for the demo video (video/index.tmpl): the hosted product at 1440x810 drawn at 1920x1080 (Chromium) and the manager card on iPhone 13 (WebKit).
//   node scripts/video-shots.mjs <base-url> <out-dir>
// Every frame is the real page; nothing is mocked. The stage replay is captured as a sequence so the video can step through it.
import { chromium, webkit, devices } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [base = "https://nod.sasateguh.com", out = "video/work/ui"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const SECTIONS = (en) => [
  ["save", en.flow.saveTitle],
  ["follow", en.flow.followTitle],
  ["must", en.must.title],
  ["build", en.build.title.replace("{name}", "Nod")],
];
const STAGE_FRAMES = 8; // frames across one stage replay
const STAGE_STEP_MS = 700; // one replay lasts about 5 s (data/demo.json step timings)

const shot = async (page, name, opts = {}) => {
  const file = join(out, `${name}.png`);
  await page.screenshot({ path: file, ...opts });
  console.log(file);
};

const desktop = await chromium.launch();
const ctx = await desktop.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3, colorScheme: "light" });
const page = await ctx.newPage();
const open = async (path) => {
  await page.goto(base + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
};

await open("/");
await page.waitForTimeout(8000);
await shot(page, "home");
// Sections the narration names, framed by their heading (text from messages/en.json).
const en = JSON.parse(readFileSync(new URL("../messages/en.json", import.meta.url), "utf8"));
for (const [name, heading] of SECTIONS(en)) {
  const h = page.getByRole("heading", { name: heading, exact: true }).first();
  await h.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 120));
  await page.waitForTimeout(900);
  await shot(page, `home-${name}`);
}

// The event-based follow-up row, high enough that the caption line leaves it readable.
await page.getByText(en.must.followups, { exact: true }).first().evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 220));
await page.waitForTimeout(900);
await shot(page, "home-must-followups");

await open("/stage");
await page.locator("button:has(svg.lucide-play)").click();
for (let i = 0; i < STAGE_FRAMES; i++) {
  await page.waitForTimeout(STAGE_STEP_MS);
  await shot(page, `stage-${i}`);
}

await open("/try");
await shot(page, "try-0");
const radios = page.getByRole("radio");
const submit = page.locator("main button[type=submit]");
for (const [i, label] of [[0, "a"], [1, "b"], [2, "c"]]) {
  if ((await radios.count()) <= i) break;
  await radios.nth(i).check();
  await submit.click();
  await page.waitForTimeout(5000);
  await shot(page, `try-${label}`);
  const approve = page.locator("[data-phase=decide]").getByRole("button").first();
  if (await approve.waitFor({ timeout: 12000 }).then(() => true, () => false)) {
    await shot(page, `try-${label}-card`);
    await approve.click();
    await page.waitForTimeout(2000);
    await shot(page, `try-${label}-decided`);
  }
  await page.goto(base + "/try", { waitUntil: "networkidle" });
}

for (const path of ["/board", "/board/learned", "/settings"]) {
  await open(path);
  await shot(page, path.slice(1).replace("/", "-"));
}
await desktop.close();

const phone = await webkit.launch();
const pctx = await phone.newContext({ ...devices["iPhone 13"] });
const p2 = await pctx.newPage();
await p2.goto(base + "/stage", { waitUntil: "networkidle" });
await p2.waitForTimeout(1500);
await p2.screenshot({ path: join(out, "phone-stage.png") });
console.log(join(out, "phone-stage.png"));
await phone.close();
