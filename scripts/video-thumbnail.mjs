// Renders the YouTube thumbnail for the demo video (1280x720 JPEG) from the live product, so it never drifts from it.
//   npm run video:thumbnail [-- https://nod.sasateguh.com]
// 1. Opens the home page on a laptop-size window, lets the hero replay reach the manager's decision, and captures the
//    phone with its decision card. 2. Fills video/thumbnail.tmpl.html with that capture, the home page title, the
//    URL and the event line from video/filem.json, and the Nod mark. 3. Writes video/thumbnail.jpg and
//    video/thumbnail.json (source URL, commit and time), failing if the JPEG is over YouTube's 2 MB limit.
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const base = (process.argv[2] ?? "https://nod.sasateguh.com").replace(/\/$/, "");
const SIZE = { width: 1280, height: 720 };
const YOUTUBE_MAX_BYTES = 2 * 1024 * 1024;
// The hero replay reaches the decision card and its stamp in about seven seconds (components/product/hero-run.tsx).
const HERO_SETTLE_MS = 10_000;

const read = (p) => readFileSync(join(root, p), "utf8");
const film = JSON.parse(read("video/filem.json")).teks;
const title = JSON.parse(read("messages/en.json")).hero.title;
const logo = read("app/icon.svg").replace(/<\?xml[^>]*>/, "");
// The template takes the palette from the site's own tokens (light theme), not from copies of the values.
const light = read("app/tokens.css").match(/:root\s*{([^}]*)}/)?.[1] ?? "";
const tokens = light
  .split("\n")
  .filter((l) => /--(background|foreground|primary|muted-foreground):/.test(l))
  .map((l) => l.replace(/\/\*.*?\*\//g, "").trim())
  .join(" ");
const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const work = join(root, "video", "work", "thumbnail");
mkdirSync(work, { recursive: true });
const phonePng = join(work, "phone.png");

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(HERO_SETTLE_MS);
  // The laptop hero (the phone version below lg is hidden at this width).
  const phone = page.locator('[data-autoplay] > [role="img"]').first();
  // Crop to the phone and the decision card (the card is rotated and hangs below the phone's box), plus room for the
  // card's shadow; the column's empty space and the "Play again" control are left out.
  const parts = await phone.locator(':scope > [aria-hidden="true"] > *').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x0: r.left, y0: r.top + window.scrollY, x1: r.right, y1: r.bottom + window.scrollY };
    }),
  );
  if (parts.length === 0) throw new Error("hero phone not found on the home page");
  // "Play again" sits right under the card; hide it rather than crop into the card's shadow.
  await page.addStyleTag({ content: "[data-autoplay] > button { visibility: hidden !important; }" });
  const pad = 28;
  const x0 = Math.min(...parts.map((p) => p.x0)) - pad;
  const y0 = Math.min(...parts.map((p) => p.y0)) - pad;
  const x1 = Math.max(...parts.map((p) => p.x1)) + pad;
  const y1 = Math.max(...parts.map((p) => p.y1)) + pad;
  await page.screenshot({ path: phonePng, fullPage: true, clip: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } });

  const html = read("video/thumbnail.tmpl.html")
    .replaceAll("{{fonts}}", pathToFileURL(join(root, "public", "fonts")).href)
    .replace("{{tokens}}", tokens)
    .replace("{{logo}}", logo)
    .replace("{{name}}", escape(film.tajuk))
    .replace("{{title}}", escape(title))
    .replace("{{url}}", escape(film.url))
    .replace("{{event}}", film.acara.split(" · ").map(escape).join("<br>"))
    .replace("{{phone}}", pathToFileURL(phonePng).href);
  const htmlPath = join(work, "thumbnail.html");
  writeFileSync(htmlPath, html);

  const card = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 1 });
  await card.goto(pathToFileURL(htmlPath).href, { waitUntil: "load" });
  await card.evaluate(() => document.fonts.ready);
  const out = join(root, "video", "thumbnail.jpg");
  await card.screenshot({ path: out, type: "jpeg", quality: 90 });

  const bytes = statSync(out).size;
  let commit = "unknown";
  try {
    commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root }).toString().trim();
  } catch {}
  writeFileSync(
    join(root, "video", "thumbnail.json"),
    JSON.stringify(
      {
        file: "video/thumbnail.jpg",
        size: SIZE,
        bytes,
        source: `${base}/ (home hero after the replay reaches the decision)`,
        from_commit: commit,
        made_at: new Date().toISOString(),
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`video/thumbnail.jpg ${Math.round(bytes / 1024)} KB from ${base}/ at ${commit}`);
  if (bytes > YOUTUBE_MAX_BYTES) {
    console.error("thumbnail.jpg is over YouTube's 2 MB limit");
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
