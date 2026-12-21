import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { E2E_ENV } from "../../playwright.config";

const read = (file: string) => JSON.parse(readFileSync(join(__dirname, "..", "..", file), "utf8"));
export const en = read("messages/en.json");
export const ms = read("messages/ms.json");
export const config = read("kit.config.json");
export const demo = read("data/demo.json");

/** Fill `{name}`-style placeholders the way lib/i18n.ts does. */
export const fill = (text: string, vars: Record<string, string | number> = {}) => {
  const all: Record<string, string | number> = { name: config.name, event: config.event, ...vars };
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => String(all[key] ?? whole));
};

/** Collects console errors, page errors and failed requests; call `expectClean()` at the end of a test. */
export function watch(page: Page, opts: { polls?: string[] } = {}) {
  const problems: string[] = [];
  // A route prefetch (?_rsc=) cut short by navigation: Chromium reports a failed request, WebKit a page error.
  // Our own links do not prefetch; this keeps the watcher honest if one is added that does.
  // `polls` names same-origin endpoints a page polls (e.g. /api/board): when the test navigates away while one is in
  // flight, WebKit reports the cut request as "... due to access control checks" even after the page aborts it.
  const cutPaths = ["_rsc=", ...(opts.polls ?? [])];
  const prefetchCut = (text: string) => cutPaths.some((p) => text.includes(p)) && /cancel|abort|access control checks/i.test(text);
  page.on("console", (m) => m.type() === "error" && !prefetchCut(m.text()) && problems.push(`console: ${m.text()}`));
  page.on("pageerror", (e) => !prefetchCut(e.message) && problems.push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) => {
    const why = r.failure()?.errorText ?? "";
    if (prefetchCut(`${r.url()} ${why}`)) return;
    problems.push(`requestfailed: ${r.url()} ${why}`);
  });
  page.on("response", (r) => r.status() >= 400 && problems.push(`http ${r.status()}: ${r.url()}`));
  return { expectClean: () => expect(problems).toEqual([]) };
}

export const TOUCH_MIN = 44; // CSS px, WCAG 2.5.5

/** Visual floor for one rendered page: nothing wider than the viewport, nothing tappable smaller than 44 px. */
export async function expectFloor(page: Page) {
  const result = await page.evaluate((min) => {
    const root = document.documentElement;
    const small: string[] = [];
    document.querySelectorAll("a, button, input:not([type=hidden]), select, textarea, summary, label:has(input)").forEach((el) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (!box.width || !box.height || style.visibility === "hidden") return;
      if (el.closest(".sr-only") || el.closest("[aria-hidden=true]") || el.closest("[data-sonner-toaster]")) return;
      if (el.matches("input[type=radio], input[type=checkbox]")) return; // measured through their label
      if (el.matches("a") && style.display.startsWith("inline") && el.closest("p, li, dd")) return; // links inside a sentence
      if (box.height < min - 0.5 || box.width < min - 0.5) {
        small.push(`${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 30)}" ${Math.round(box.width)}x${Math.round(box.height)}`);
      }
    });
    // Name what sticks out, so a failure says which element to fix instead of only how many pixels.
    const wide = [...document.querySelectorAll("body *")]
      .map((el) => ({ el, right: el.getBoundingClientRect().right }))
      .filter((x) => x.right > root.clientWidth + 0.5)
      .sort((a, b) => b.right - a.right)
      .slice(0, 6)
      .map((x) => `${x.el.tagName.toLowerCase()}.${String(x.el.className).split(" ").slice(0, 4).join(".")} right=${Math.round(x.right)} "${(x.el.textContent ?? "").trim().slice(0, 24)}"`);
    const overflow = root.scrollWidth - root.clientWidth;
    return { overflow, wide: overflow > 0 ? wide : [], small };
  }, TOUCH_MIN);
  expect(result.wide, `horizontal overflow of ${result.overflow}px`).toEqual([]);
  expect(result.overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
  expect(result.small, "touch targets under 44 px").toEqual([]);
}

/** Call one of the agent's functions on the server under test (`base` names the second server). */
export const fn = (request: APIRequestContext, name: string, body: Record<string, unknown>, base = "") =>
  request.post(`${base}/api/kipps/${E2E_ENV.NOD_FN_SECRET}/${name}`, { data: body }).then(async (r) => {
    expect(r.status(), `${name} answers`).toBe(200);
    return r.json();
  });

/** A link signed with the e2e secret, the way src/escalation/links.ts signs it. */
export function token(claims: { e: string; m: string; x: number; n: string }) {
  const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const sig = createHmac("sha256", E2E_ENV.NOD_LINK_SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}
