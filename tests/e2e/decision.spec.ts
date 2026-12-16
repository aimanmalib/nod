import { createHmac } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { E2E_ENV } from "../../playwright.config";
import { en, expectFloor, ms, watch } from "./helpers";

// The manager's decision page /d/<token> (PRD §5.4) on the production build, reached the way a judge reaches it: judge mode
// opens a sandbox stay, request_action sends a request to the manager and returns the signed link in the chat (D-N13).
// Labels are read from messages/*.json; offers and reasons are whatever the page lists, so config edits stay green.

const fn = (request: APIRequestContext, name: string, body: Record<string, unknown>) =>
  request.post(`/api/kipps/${E2E_ENV.NOD_FN_SECRET}/${name}`, { data: body }).then(async (r) => {
    expect(r.status(), `${name} answers`).toBe(200);
    return r.json();
  });

async function escalation(request: APIRequestContext, body: Record<string, unknown>) {
  const judge = await fn(request, "judge_mode", { lang: "en" });
  const r = await fn(request, "request_action", { booking_code: judge.booking_code, tried: "same-type room: none clean", ...body });
  expect(r.decision_link, "the judge gets the link in the chat").toBeTruthy();
  return { path: new URL(r.decision_link).pathname, id: String(r.escalation_id), code: String(judge.booking_code) };
}

const roomMove = (request: APIRequestContext) =>
  escalation(request, {
    type: "room_move",
    reason: "ac",
    desired_room_type: "deluxe",
    lang: "hi-Latn",
    guest_text: "AC kharab hai, room badal do",
    ask_en: "Move me to another room, the AC is broken",
  });

/** A link signed with the e2e secret, the way src/escalation/links.ts signs it. */
function token(claims: { e: string; m: string; x: number; n: string }) {
  const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const sig = createHmac("sha256", E2E_ENV.NOD_LINK_SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}

// Screenshots are written only when SHOTS_DIR names a folder (e.g. SHOTS_DIR=/tmp/shots npx playwright test).
const SHOTS = process.env.SHOTS_DIR;
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/decision-${name}-${test.info().project.name}.png`, fullPage: true });
}

const decided = (page: Page) => page.locator("article[data-state=decided]");

test("Approve: the brief, the clock, one tap, then the page is read-only with who decided", async ({ page, request }) => {
  const log = watch(page);
  const { path } = await roomMove(request);
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.decide.title);
  await expect(page.getByText("AC kharab hai, room badal do")).toBeVisible();
  await expect(page.getByText("Move me to another room, the AC is broken")).toBeVisible();
  await expect(page.getByTestId("timer")).toContainText(en.decide.waitingSince.split(" {")[0]);
  await expectFloor(page);
  await shot(page, "open");

  // A second look (a chat app's preview, a reload) does not use the link up.
  await page.reload();
  await page.getByRole("button", { name: en.decide.approve }).click();
  await expect(decided(page)).toBeVisible();
  await expect(page.locator("[data-outcome=approved] [data-stamp]")).toHaveText(en.decide.stamp.approved);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.decide.titleDone);
  await expect(page.getByText(en.decide.decidedBy.split(" {")[0])).toBeVisible();
  await expect(page.getByRole("button", { name: en.decide.approve })).toHaveCount(0);
  await expectFloor(page);
  await shot(page, "approved");
  log.expectClean();
});

test("Change: a counter-offer from the list is sent instead", async ({ page, request }) => {
  const log = watch(page);
  const { path } = await roomMove(request);
  await page.goto(path);
  await page.getByText(en.decide.change, { exact: true }).click();
  const offers = page.locator("input[name=offer]");
  expect(await offers.count()).toBeGreaterThan(0);
  const pick = page.locator("label:has(input[name=offer])").last();
  const chosen = (await pick.innerText()).trim();
  await pick.click();
  await expectFloor(page);
  await shot(page, "change");
  await page.getByRole("button", { name: en.decide.changeSubmit }).click();
  await expect(page.locator("[data-outcome=changed] [data-stamp]")).toHaveText(en.decide.stamp.changed);
  await expect(page.getByText(en.decide.choice.replace("{choice}", chosen))).toBeVisible();
  log.expectClean();
});

test("Decline: a reason chip, and the guest is told in their language file", async ({ page, request }) => {
  const log = watch(page);
  const { path } = await roomMove(request);
  await page.goto(path);
  await page.getByText(en.decide.decline, { exact: true }).click();
  await page.locator("label:has(input[name=reason])").first().click();
  await page.getByRole("button", { name: en.decide.declineSubmit }).click();
  await expect(page.locator("[data-outcome=declined] [data-stamp]")).toHaveText(en.decide.stamp.declined);
  await expect(page.getByText(en.decide.toldGuest, { exact: true }).last()).toBeVisible();
  log.expectClean();
});

test("Take over: the agent is told to hand the chat to a person", async ({ page, request }) => {
  const log = watch(page);
  const { path, id } = await roomMove(request);
  await page.goto(path);
  await page.getByText(en.decide.takeOver, { exact: true }).click();
  await page.getByRole("button", { name: en.decide.takeOverSubmit }).click();
  await expect(page.locator("[data-outcome=taken_over] [data-stamp]")).toHaveText(en.decide.stamp.taken_over);
  const status = await fn(request, "check_status", { escalation_id: id });
  expect(status.handover).toBe(true);
  log.expectClean();
});

test("a new question: the answer box, saved for future guests by default", async ({ page, request }) => {
  const log = watch(page);
  // One question per browser: the first run teaches it, and a taught question is answered without a manager.
  const q = test.info().project.name.startsWith("webkit") ? "Can I bring my cat to the haveli?" : "Is there a printer near reception for boarding passes?";
  const { path } = await escalation(request, { type: "unknown_question", question_en: q, topic: "pets", ask_en: q, guest_text: q, lang: "en" });
  await page.goto(path);
  await expect(page.getByRole("checkbox", { name: en.decide.save })).toBeChecked();
  await page.getByLabel(en.decide.answerLabel).fill("Small, calm cats are welcome in garden rooms.");
  await shot(page, "question");
  await page.getByRole("button", { name: en.decide.answerSubmit }).click();
  await expect(page.locator("[data-outcome=answered] [data-stamp]")).toHaveText(en.decide.stamp.answered);
  await expect(page.getByText("Small, calm cats are welcome in garden rooms.", { exact: false })).toBeVisible();
  log.expectClean();
});

test("an expired or forged link says so and offers no buttons", async ({ page, request }) => {
  const log = watch(page);
  const { id } = await roomMove(request);
  await page.goto(`/d/${token({ e: id, m: "chat", x: Date.now() - 60_000, n: "expiredlink" })}`);
  await expect(page.locator("[data-problem=expired]")).toContainText(en.decide.problem.expired);
  await expect(page.getByRole("button", { name: en.decide.approve })).toHaveCount(0);
  await shot(page, "expired");
  const live = token({ e: id, m: "chat", x: Date.now() + 60_000, n: "forgedlink" });
  await page.goto(`/d/${live.slice(0, -4)}AAAA`);
  await expect(page.locator("[data-problem=bad_signature]")).toBeVisible();
  log.expectClean();
});

test("BM labels, and nothing sticks out at 320 px with a panel open", async ({ page, request }) => {
  const log = watch(page);
  const { path } = await roomMove(request);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(path);
  await page.getByRole("button", { name: "BM" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ms.decide.title);
  await page.evaluate(() => window.scrollBy(0, 400));
  await page.getByText(ms.decide.change, { exact: true }).click();
  await expectFloor(page);
  await page.getByText(ms.decide.decline, { exact: true }).click();
  await expectFloor(page);
  await shot(page, "ms-320");
  log.expectClean();
});
