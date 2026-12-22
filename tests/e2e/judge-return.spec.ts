import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { CHAT_BASE, CHAT_NUMBER } from "../../playwright.config";
import { en, expectFloor, fill, fn, ms, token, watch } from "./helpers";

// After deciding a judge-mode request, the page leads back to the WhatsApp chat with "status <code>" typed in (F6, D116).
// Only there: a guest's own request, or a server without the agent's number, shows no chat link and no number.
/** A guest of the seeded hotel, one per browser: a request decided in the first run is answered, not sent again, in the second. */
const guestStay = () => String(JSON.parse(readFileSync(join(__dirname, "../../data/pms.seed.json"), "utf8")).bookings[test.info().project.name.startsWith("webkit") ? 0 : 1].code);
const back = (page: Page) => page.getByTestId("judge-return");
const waLinks = (page: Page) => page.locator('a[href*="wa.me"]');

async function open(request: APIRequestContext, booking_code: string, base: string) {
  const body = { booking_code, type: "refund", amount: "2500", currency: "INR", reason: "tour cancelled", ask_en: "Refund the tour", tried: "refund rules" };
  const r = await fn(request, "request_action", body, base);
  expect(r.result).toBe("sent_to_manager");
  return `${base}/d/${token({ e: String(r.escalation_id), m: "chat", x: Date.now() + 600_000, n: `return-${r.escalation_id}` })}`;
}
const judgeStay = async (request: APIRequestContext, base: string) => String((await fn(request, "judge_mode", { lang: "en" }, base)).booking_code);

async function decline(page: Page) {
  await page.getByText(en.decide.decline, { exact: true }).click();
  await page.getByRole("button", { name: en.decide.declineSubmit }).click();
  await expect(page.locator("[data-outcome=declined]")).toBeVisible();
}

test("judge mode: Decline, then one tap back to the guest chat, in English and BM, down to 320 px", async ({ page, request }) => {
  const log = watch(page);
  const stay = await judgeStay(request, CHAT_BASE);
  await page.goto(await open(request, stay, CHAT_BASE));
  await expect(waLinks(page), "nothing to go back for before the decision").toHaveCount(0);
  await decline(page);
  const text = `status ${stay}`;
  const link = back(page).getByRole("link", { name: en.decide.backToChat });
  await expect(link).toHaveAttribute("href", `https://wa.me/${CHAT_NUMBER}?text=${encodeURIComponent(text)}`);
  await expect(back(page)).toContainText(fill(en.decide.backToChatHint, { text }));
  await expectFloor(page);
  const shots = process.env.SHOTS_DIR;
  if (shots) await page.screenshot({ path: `${shots}/judge-return-en-${test.info().project.name}.png`, fullPage: true });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole("button", { name: "BM", exact: true }).click();
  await expect(back(page).getByRole("link", { name: ms.decide.backToChat })).toBeVisible();
  await expectFloor(page);
  if (shots) await page.screenshot({ path: `${shots}/judge-return-ms320-${test.info().project.name}.png`, fullPage: true });
  log.expectClean();
});

test("a guest's own request: decided, and no chat link or number on the page", async ({ page, request }) => {
  const log = watch(page);
  await page.goto(await open(request, guestStay(), CHAT_BASE));
  await decline(page);
  await expect(back(page)).toHaveCount(0);
  expect(await page.content()).not.toContain(CHAT_NUMBER);
  log.expectClean();
});

test("a server without the agent's number: a judge's decision shows no chat link", async ({ page, request }) => {
  const log = watch(page);
  await page.goto(await open(request, await judgeStay(request, ""), ""));
  await decline(page);
  await expect(back(page)).toHaveCount(0);
  await expect(waLinks(page)).toHaveCount(0);
  log.expectClean();
});
