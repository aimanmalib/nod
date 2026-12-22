import { expect, test, type Page } from "@playwright/test";
import { config, demo, en, fill, ms, watch } from "./helpers";

// The path a judge takes in their first two minutes. If this file is green on both engines, the entry can be judged.
const story = (id: string) => demo.scenarios.find((s: { id: string }) => s.id === id);
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const heroOutcome = story(demo.hero.scenario).ending;

test("first screen: one sentence names the problem, one primary action, the product in a frame", async ({ page }) => {
  const log = watch(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.hero.title);
  const primary = page.locator("main").getByRole("link", { name: en.hero.primary, exact: true });
  await expect(primary).toBeVisible();
  const box = await primary.boundingBox();
  expect(box!.y + box!.height, "primary action sits on the first screen").toBeLessThanOrEqual(page.viewportSize()!.height);
  // the product is ON the first screen at both sizes (a drawn phone on a laptop, its key card on a phone)
  const product = page.getByRole("img", { name: fill(en.hero.frameLabel) });
  await expect(product).toBeVisible();
  expect((await product.boundingBox())!.y, "product starts on the first screen").toBeLessThan(page.viewportSize()!.height);
  await expect(page.getByText(fill(en.hero.how))).toBeVisible();
  // the event strip: honest label always; slides / video / source links only when kit.config.json sets them
  const notice = page.getByTestId("notice");
  await expect(notice).toContainText(fill(en.notice.text));
  for (const [key, label] of [["slides", en.notice.slides], ["video", en.notice.video], ["repo", en.notice.source]] as const) {
    await expect(notice.getByRole("link", { name: label })).toHaveCount(config[key] ? 1 : 0);
  }
  // the product in the frame is alive: the run plays once and the stamp lands
  await expect(page.locator(`main [data-outcome=${heroOutcome}] [data-stamp]:visible`).first()).toBeVisible();
  log.expectClean();
});

test("judge path: the guest asks, the visitor plays the manager, the guest is told", async ({ page }) => {
  const log = watch(page);
  await page.goto("/");
  await page.locator("main").getByRole("link", { name: en.hero.primary, exact: true }).click();
  await expect(page).toHaveURL(/\/try$/);
  await expect(heading(page)).toHaveText(en.try.title);
  // not a live chat, and the page says so before anything is sent (D21)
  await expect(page.getByTestId("replay-note")).toHaveText(en.try.replayNote);

  for (const [button, decision] of [[en.manager.approve, "approved"], [en.manager.decline, "declined"]] as const) {
    await page.getByRole("radio", { name: story("manager").ask }).check();
    await page.getByRole("button", { name: en.try.submit }).click();
    // the run stops here until a person decides
    await expect(page.locator("[data-phase=decide]")).toBeVisible();
    await expect(heading(page)).toHaveText(en.try.decide);
    await expect(page.getByTestId("replay-note")).toHaveCount(0);
    await expect(heading(page)).toBeFocused();
    await page.waitForTimeout(demo.steps.decided.ms + 500);
    await expect(page.locator("[data-phase=decide]")).toBeVisible();

    await page.getByRole("button", { name: button }).click();
    await expect(page.locator(`[data-phase=${decision}]`)).toBeVisible();
    await expect(heading(page)).toHaveText(en.try[decision]);
    await expect(page.getByTestId("reply")).toHaveText(story("manager").reply[decision]);
    await page.getByRole("button", { name: en.try.again }).click();
    await expect(heading(page)).toHaveText(en.try.title);
  }
  log.expectClean();
});

test("judge path: the guest is answered in the language they wrote in, one run per language", async ({ page }) => {
  const log = watch(page);
  await page.goto("/try");
  const manager = story("manager");
  for (const v of manager.variants) {
    const ask = v.ask ?? manager.ask;
    const reply = (v.reply ?? manager.reply).approved;
    // the picker is native radios drawn as a segmented control: tap the visible language name
    await page.locator("label").filter({ has: page.getByRole("radio", { name: v.name, exact: true }) }).click();
    await expect(page.getByRole("radio", { name: v.name, exact: true })).toBeChecked();
    // the message in the list follows the language picked
    await page.getByRole("radio", { name: ask }).check();
    await page.getByRole("button", { name: en.try.submit }).click();
    await page.getByRole("button", { name: en.manager.approve }).click();
    const answer = page.getByTestId("reply");
    await expect(answer).toHaveText(reply);
    await expect(answer).toHaveAttribute("lang", v.lang);
    await page.getByRole("button", { name: en.try.again }).click();
  }
  log.expectClean();
});

test("judge path: inside the rules nobody is asked; with no answer the request stays open", async ({ page }) => {
  const log = watch(page);
  await page.goto("/try");
  await page.getByRole("radio", { name: story("auto").ask }).check();
  await page.getByRole("button", { name: en.try.submit }).click();
  await expect(page.locator("[data-phase=auto]")).toBeVisible();
  await expect(page.locator("[data-step=sent]")).toHaveCount(0);
  await expect(page.getByTestId("reply")).toHaveText(story("auto").reply.auto);

  await page.getByRole("button", { name: en.try.again }).click();
  await page.getByRole("radio", { name: story("silent").ask }).check();
  await page.getByRole("button", { name: en.try.submit }).click();
  await expect(page.locator("[data-phase=open]")).toBeVisible();
  await expect(heading(page)).toHaveText(en.try.open);
  await expect(page.locator("[data-step=held][data-state=failed]")).toBeVisible();
  await expect(page.getByTestId("reply")).toHaveText(story("silent").reply.open);
  log.expectClean();
});

test("demo stage: every actor on one screen, timed stepper, a total that only counts settled requests", async ({ page }) => {
  const log = watch(page);
  await page.goto("/stage");
  const total = page.getByTestId("board-total");
  await expect(total).toHaveText(String(demo.board.closedBefore));
  await expect(page.getByTestId("caption")).toHaveText(en.stage.captionIdle);

  // walk one step by hand, the way a presenter does
  await page.getByRole("button", { name: en.stage.next }).click();
  await expect(page.locator("[data-step=asked][data-state=active]")).toBeVisible();
  await expect(page.getByTestId("caption")).toHaveText(en.stage.caption.asked);

  // then let it run
  await page.getByRole("button", { name: en.stage.play, exact: true }).click();
  await expect(page.locator("[data-phase=approved]")).toBeVisible();
  await expect(total).toHaveText(String(demo.board.closedBefore + 1));
  await expect(page.getByTestId("caption")).toHaveText(en.stage.end.approved);
  await expect(page.locator("[data-stamp=accent]")).toHaveCount(1);

  await page.getByText(en.stage.storySilent).click();
  await page.getByRole("button", { name: en.stage.play, exact: true }).click();
  await expect(page.locator("[data-phase=open]")).toBeVisible();
  await expect(page.locator("[data-step=held][data-state=failed]")).toBeVisible();
  await expect(total).toHaveText(String(demo.board.closedBefore));
  // the newest reminder is inside the drawn phone, not cut off below its edge
  await page.locator("figure").nth(1).scrollIntoViewIfNeeded();
  await expect(page.locator("[data-note=held]")).toBeInViewport({ ratio: 0.99 });
  log.expectClean();
});

test("language: the toggle switches every screen and the choice survives a reload", async ({ page }) => {
  const log = watch(page);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("button", { name: "BM", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ms.hero.title);
  await expect(page.locator("html")).toHaveAttribute("lang", "ms");
  const primary = await page.locator("main").getByRole("link", { name: ms.hero.primary, exact: true }).boundingBox();
  expect(primary!.y + primary!.height, "primary action sits on the first screen in Malay too").toBeLessThanOrEqual(page.viewportSize()!.height);
  await page.goto("/try");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ms.try.title);
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.try.title);
  log.expectClean();
});

test("reduced motion: the hero shows the end state without playing", async ({ page }) => {
  // No stopwatch here: on a busy machine hydration alone can take seconds. The app says whether it skipped the run
  // (data-autoplay="off"), and the end state must be showing inside that same element.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator(`main [data-autoplay=off] [data-outcome=${heroOutcome}]:visible`).first()).toBeVisible();
});

test.describe("first paint, before any script runs", () => {
  test.use({ javaScriptEnabled: false });
  // The server HTML is what a judge sees first. The frame must already hold the guest's message, the agent's answer
  // (laptop) and the manager's card, drawn at full opacity: not empty, not waiting for an entrance animation.
  test("the hero frame is full", async ({ page }) => {
    await page.goto("/");
    const frame = page.locator("main [role=img]:visible").first();
    const opaque = (sel: string) =>
      frame.locator(sel).evaluateAll((els) =>
        els.filter((el) => {
          let o = 1;
          for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
          return o > 0.9 && el.getBoundingClientRect().height > 0;
        }).length,
      );
    const laptop = page.viewportSize()!.width >= 1024;
    expect(await opaque("p[lang]"), "guest bubbles drawn on first paint").toBeGreaterThanOrEqual(laptop ? 2 : 1);
    expect(await opaque("[data-outcome=waiting]"), "the manager's card drawn on first paint").toBeGreaterThanOrEqual(1);
  });
});

test("full motion: the hero plays the run (autoplay is on)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("main [data-autoplay=on]:visible").first()).toBeVisible();
  await expect(page.locator("main [data-autoplay=off]")).toHaveCount(0);
});

test("home: the judge's links, the true state of every part, and questions that open, in both languages", async ({ page }) => {
  const log = watch(page);
  await page.goto("/");
  for (const [lang, words] of [["EN", en], ["BM", ms]] as const) {
    await page.getByRole("button", { name: lang, exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", lang === "EN" ? "en" : "ms");
    await expect(page.getByRole("heading", { name: words.problem.title })).toBeVisible();
    // no chat link while the server has no number; the video plays above the list once the config has one
    await expect(page.getByTestId("judge-steps").getByRole("link")).toHaveCount(3);
    await expect(page.getByTestId("demo-video")).toHaveCount(config.video ? 1 : 0);
    // one card per part on a phone, one table row on a laptop
    const phone = page.viewportSize()!.width < 640;
    const parts = phone ? page.getByTestId("build-cards").getByRole("listitem") : page.locator("tbody").getByRole("row");
    await expect(parts).toHaveCount(demo.build.length);
    for (const [i, row] of demo.build.entries()) {
      await expect(parts.nth(i)).toContainText(words.build[row.id]);
      await expect(parts.nth(i)).toContainText(words.build[row.state]);
    }
    const must = page.getByTestId("must-show").getByRole("listitem");
    await expect(must).toHaveCount(demo.mustShow.length);
    for (const [i, row] of demo.mustShow.entries()) {
      await expect(must.nth(i)).toContainText(words.must[row.id]);
      await expect(must.nth(i)).toContainText(words.must.state[row.state]);
      for (const file of row.evidence) await expect(must.nth(i)).toContainText(file);
    }
    const answer = page.getByText(fill(words.faq.silentA));
    await expect(answer).toBeHidden();
    await page.getByText(words.faq.silent).click();
    await expect(answer).toBeVisible();
    await page.getByText(words.faq.silent).click();
  }
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await page.getByTestId("judge-steps").getByRole("link", { name: en.judge.board }).click();
  await expect(page).toHaveURL(/\/board$/);
  log.expectClean();
});
