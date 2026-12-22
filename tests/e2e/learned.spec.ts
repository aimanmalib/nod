import { expect, test, type APIRequestContext } from "@playwright/test";
import { E2E_ENV } from "../../playwright.config";
import { en, expectFloor, ms, watch } from "./helpers";

// /board/learned (PRD §5.6, D28): a manager teaches an answer on the decision page, the owner opens the list with the admin
// token and undoes it, and the next guest with the same question goes to a manager again. Labels from messages/*.json.

// Screenshots only when SHOTS_DIR names a folder (e.g. SHOTS_DIR=/tmp/shots npx playwright test).
const shot = async (page: import("@playwright/test").Page, name: string) => {
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/learned-${name}-${test.info().project.name}.png`, fullPage: true });
};

const fn = (request: APIRequestContext, name: string, body: Record<string, unknown>) =>
  request.post(`/api/kipps/${E2E_ENV.NOD_FN_SECRET}/${name}`, { data: body }).then(async (r) => {
    expect(r.status(), `${name} answers`).toBe(200);
    return r.json();
  });

async function teach(request: APIRequestContext, page: import("@playwright/test").Page, q: string, answer: string) {
  const judge = await fn(request, "judge_mode", { lang: "en" });
  const r = await fn(request, "request_action", { booking_code: judge.booking_code, type: "unknown_question", tried: "faq: no match", topic: "e2e_undo", question_en: q, ask_en: q, guest_text: q, lang: "en" });
  expect(r.decision_link, JSON.stringify(r)).toBeTruthy();
  await page.goto(new URL(r.decision_link).pathname);
  await page.getByLabel(en.decide.answerLabel).fill(answer);
  await page.getByRole("button", { name: en.decide.answerSubmit }).click();
  await expect(page.locator("[data-outcome=answered] [data-stamp]")).toHaveText(en.decide.stamp.answered);
}

test("undo a taught answer: token, list, undo, and the question goes back to a manager", async ({ page, request }) => {
  const webkit = test.info().project.name.startsWith("webkit");
  const q = webkit ? "Do you lend umbrellas for the monsoon walk?" : "Can the kitchen pack a breakfast box for a 5 am train?";
  const answer = webkit ? "Yes, two large umbrellas wait by the door." : "Yes, ask the night desk by 10 pm.";
  await teach(request, page, q, answer);
  expect((await fn(request, "answer_lookup", { question_en: q, lang: "en" })).source).toBe("learned");

  const log = watch(page);
  await page.goto("/board");
  await page.getByRole("link", { name: en.learned.boardLink }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.learned.title);
  await page.getByLabel(en.learned.tokenLabel).fill(E2E_ENV.NOD_ADMIN_TOKEN);
  await page.getByRole("button", { name: en.learned.open }).click();

  const row = page.locator("[data-learned]", { hasText: q });
  await expect(row).toHaveAttribute("data-state", "active");
  await expect(row.getByTestId("learned-state")).toHaveText(en.learned.active);
  await expectFloor(page);
  await row.getByRole("button", { name: en.learned.revoke }).click();
  await expect(page.getByRole("status")).toHaveText(en.learned.done);
  await expect(row).toHaveAttribute("data-state", "revoked");
  await shot(page, "list");
  await expect(row.getByRole("button", { name: en.learned.revoke })).toHaveCount(0);

  // The token stays for this tab: a reload opens the list again without asking.
  await page.reload();
  await expect(page.locator("[data-learned]", { hasText: q })).toHaveAttribute("data-state", "revoked");
  await page.getByRole("button", { name: en.learned.lock }).click();
  await expect(page.getByLabel(en.learned.tokenLabel)).toHaveValue("");
  log.expectClean();

  const after = await fn(request, "answer_lookup", { question_en: q, lang: "en" });
  expect(after.source ?? null, "an undone answer is not used again").not.toBe("learned");
});

test("a wrong token is refused and shows nothing; BM labels fit at 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/board/learned");
  await page.getByRole("button", { name: "BM", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ms.learned.title);
  await page.getByLabel(ms.learned.tokenLabel).fill("not-the-token");
  await page.getByRole("button", { name: ms.learned.open }).click();
  await expect(page.locator("#admin-token-error")).toHaveText(ms.learned.denied);
  await expect(page.getByTestId("learned-list")).toHaveCount(0);
  await shot(page, "denied-320");
  await expectFloor(page);
});
