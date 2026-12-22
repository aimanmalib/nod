import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { E2E_ENV } from "../../playwright.config";
import { en, expectFloor, ms, watch } from "./helpers";

// /board on the production build (PRD §5.10, H6): a request sent through the same API functions the Kipps agent calls shows
// up on an open board within 3 s (poll 2 s), with its ladder countdown; a decision moves it to the decided lane. Words come
// from messages/*.json. With BOARD_EVIDENCE=<folder> the measured delays are written there as board.json.

const fn = (request: APIRequestContext, name: string, body: Record<string, unknown>) =>
  request.post(`/api/kipps/${E2E_ENV.NOD_FN_SECRET}/${name}`, { data: body }).then(async (r) => {
    expect(r.status(), `${name} answers`).toBe(200);
    return r.json();
  });

const H6_MS = 3000;
// The board polls this endpoint; a poll cut by the test's own navigation is not a page fault (helpers.ts watch).
const POLLS = ["/api/board"];
// Screenshots only when SHOTS_DIR names a folder.
const shot = (page: Page, name: string) =>
  process.env.SHOTS_DIR ? page.screenshot({ path: `${process.env.SHOTS_DIR}/board-${name}-${test.info().project.name}.png`, fullPage: true }) : undefined;
const seen: { project: string; what: string; ms: number }[] = [];

test("a new request appears within 3 s with its countdown, a decision moves it to decided", async ({ page, request }, info) => {
  const log = watch(page, { polls: POLLS });
  await page.goto("/board");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.live.title);
  await expect(page.getByTestId("live-board")).toBeVisible();
  await expectFloor(page);

  const judge = await fn(request, "judge_mode", { lang: "en" });
  const sent = Date.now();
  const r = await fn(request, "request_action", {
    booking_code: judge.booking_code,
    type: "room_move",
    reason: "ac",
    desired_room_type: "deluxe",
    lang: "hi-Latn",
    tried: "same-type room: none clean",
    ask_en: "Move me to another room, the AC is broken",
  });
  const card = page.locator(`[data-lane=waiting] [data-request="${r.escalation_id}"]`);
  await expect(card).toBeVisible({ timeout: H6_MS });
  seen.push({ project: info.project.name, what: "request_waiting", ms: Date.now() - sent });
  await expect(card).toContainText("Move me to another room, the AC is broken");
  await expect(card).toContainText(en.live.fastClock);
  await expect(card.getByTestId("countdown")).toHaveText(/\d+:\d\d/);
  await expect(card.locator("[data-step=next]")).toHaveCount(1);
  await expectFloor(page);
  await shot(page, "waiting");

  // The judge plays the manager: the signed link from the chat, then Approve.
  await page.goto(new URL(r.decision_link).pathname);
  await page.getByRole("button", { name: en.decide.approve }).click();
  await expect(page.locator("article[data-state=decided]")).toBeVisible();
  await page.goto("/board");
  const done = page.locator(`[data-lane=decided] [data-request="${r.escalation_id}"]`);
  await expect(done).toBeVisible();
  await expect(done).toContainText(en.live.outcome.approved);
  const [before, after] = en.live.humanTime.split("{n}");
  await expect(done).toContainText(new RegExp(`${before}\\d+${after}`));
  await expect(page.getByTestId("event-tail")).toContainText("escalation.decided");
  await shot(page, "decided");
  log.expectClean();
});

// Regression: one WebKit run in three failed when the decision-link navigation cut a poll in flight. The poll is held
// open here so the cut always happens; other faults on the page still fail the test.
test("leaving /board while a poll is in flight is not reported as a fault", async ({ page }) => {
  const log = watch(page, { polls: POLLS });
  let held = false;
  await page.route("**/api/board", async (route) => {
    held = true;
    await new Promise((r) => setTimeout(r, 4000));
    await route.continue().catch(() => undefined);
  });
  await page.goto("/board");
  await expect(page.getByTestId("live-board")).toBeVisible();
  await expect.poll(() => held, { timeout: 10_000 }).toBe(true);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  log.expectClean();
});

test("Malay labels and no overflow at 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/board");
  await page.getByRole("button", { name: "BM", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ms.live.title);
  await expectFloor(page);
  await shot(page, "ms-320");
});

test.afterAll(() => {
  const dir = process.env.BOARD_EVIDENCE;
  if (!dir || !seen.length) return;
  mkdirSync(dir, { recursive: true });
  const file = `${dir}/board.json`;
  // Each browser runs in its own worker: keep the other browser's runs from this file, replace this one's.
  const mine = new Set(seen.map((r) => r.project));
  const earlier = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")).runs as typeof seen).filter((r) => !mine.has(r.project)) : [];
  writeFileSync(
    file,
    JSON.stringify(
      {
        what: "Time from the API call returning to the request being visible on an open /board (production build, poll from config/nod.json board.poll_ms)",
        limit_ms: H6_MS,
        at: new Date().toISOString(),
        runs: [...earlier, ...seen],
      },
      null,
      2,
    ) + "\n",
  );
});
