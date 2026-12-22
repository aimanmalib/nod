import { expect, test } from "@playwright/test";
import { en, ms, expectFloor, watch } from "./helpers";

// Visual floor, measured not eyeballed: no horizontal overflow (also at 320 px, also in the long language),
// every tappable thing at least 44 px, a clean console, on every page and in every state a judge can reach.
const PAGES = ["/", "/try", "/stage", "/dev", "/settings"];
const NARROW = { width: 320, height: 640 };

for (const path of PAGES) {
  test(`floor ${path}`, async ({ page }) => {
    const log = watch(page);
    await page.goto(path);
    await expectFloor(page);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expectFloor(page);

    await page.setViewportSize(NARROW);
    await page.goto(path);
    await expectFloor(page);

    await page.getByRole("button", { name: "BM", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "ms");
    await expectFloor(page);
    log.expectClean();
  });
}

test("floor: every state of the judge path and the stage at 320 px", async ({ page }) => {
  const log = watch(page);
  await page.setViewportSize(NARROW);
  await page.goto("/try");
  await page.getByRole("button", { name: en.try.submit }).click();
  await expectFloor(page); // working
  await expect(page.locator("[data-phase=decide]")).toBeVisible();
  await expectFloor(page); // the manager's card
  await page.getByRole("button", { name: en.manager.approve }).click();
  await expect(page.locator("[data-phase=approved]")).toBeVisible();
  await expectFloor(page);

  await page.goto("/stage");
  await page.getByText(en.stage.storySilent).click();
  await page.getByRole("button", { name: en.stage.play }).click();
  await expect(page.locator("[data-phase=open]")).toBeVisible();
  await expectFloor(page);
  log.expectClean();
});

test("floor: step labels never run into each other, in the longer language at 320 px", async ({ page }) => {
  await page.setViewportSize(NARROW);
  await page.goto("/stage");
  await page.getByRole("button", { name: "BM", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "ms");
  for (const story of [ms.stage.storyManager, ms.stage.storyAuto, ms.stage.storySilent]) {
    await page.getByText(story).click();
    const clashes = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll("[data-label]")]
        .filter((el) => getComputedStyle(el).position !== "absolute")
        .map((el) => {
          const range = document.createRange();
          range.selectNodeContents(el.querySelector("p")!.firstChild!); // the words themselves, not their column
          return { text: range.toString(), box: range.getBoundingClientRect() };
        });
      return boxes.slice(1).filter((b, i) => boxes[i].box.right > b.box.left).map((b) => b.text);
    });
    expect(clashes, story).toEqual([]);
  }
});

test("settings: every request type shows its rule, in both languages", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.locator('[data-testid^="rule-"]')).toHaveCount(10);
  await expect(page.getByText("config/escalation.json").first()).toBeVisible();
  await page.getByRole("button", { name: "BM", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ms.settings.title);
});
