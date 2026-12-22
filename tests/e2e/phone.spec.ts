import { expect, test, type Page } from "@playwright/test";
import { config, demo, en, expectFloor, ms, watch } from "./helpers";

// The site as a judge holds it: what Play shows, how the hero ends, the video on the page, and red marks that can be read.
const NARROW = { width: 320, height: 640 };
const CONTRAST_MIN = 4.5; // WCAG 1.4.3, text of any size
const manager = demo.scenarios.find((s: { id: string }) => s.id === demo.hero.scenario);
const narrow = () => test.info().project.name.startsWith("webkit");

/** Lowest text contrast among the visible elements matched, each against its own fill. */
const contrast = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((els) => {
    const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const light = (css: string) => {
      paint.clearRect(0, 0, 1, 1);
      paint.fillStyle = css;
      paint.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...paint.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratios = els
      .filter((el) => el.getBoundingClientRect().height > 0)
      .map((el) => {
        const s = getComputedStyle(el);
        const [a, b] = [light(s.color), light(s.backgroundColor)].sort((x, y) => y - x);
        return (a + 0.05) / (b + 0.05);
      });
    return ratios.length ? Math.min(...ratios) : 0;
  });

test("stage: Play brings the caption and both phones into view, and the stamp lands inside the frame at 320 px", async ({ page }) => {
  const log = watch(page);
  for (const [size, lang, words] of [[page.viewportSize()!, "EN", en], [NARROW, "BM", ms]] as const) {
    if (size === NARROW && !narrow()) continue;
    await page.setViewportSize(size);
    await page.goto("/stage");
    await page.getByRole("button", { name: lang, exact: true }).click();
    await page.getByRole("button", { name: words.stage.play, exact: true }).click();
    await expect(page.getByTestId("caption")).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator("[data-phase=approved]")).toBeVisible();
    await expect(page.getByTestId("caption")).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator("figure [data-stamp=accent]")).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator("figure").first().getByText(manager.reply.approved)).toBeInViewport({ ratio: 0.99 });
    await expectFloor(page);
  }
  log.expectClean();
});

test("hero on a phone: the run ends with the guest's answer, and the button does not move", async ({ page }) => {
  test.skip(!narrow(), "the laptop hero is the drawn phone");
  await page.goto("/");
  const button = page.locator("main").getByRole("link", { name: en.hero.primary, exact: true });
  const before = await button.boundingBox();
  const reply = page.locator("[data-answer=reply]");
  await expect(reply).toHaveText(manager.reply.approved);
  await expect(reply).toHaveCSS("opacity", "1");
  await expect(page.locator("[data-answer=ack]")).toHaveCSS("opacity", "0");
  await expect(reply).toBeInViewport({ ratio: 0.99 });
  expect((await button.boundingBox())!.y).toBeCloseTo(before!.y, 0);
});

test("the video plays on the page, and YouTube hears nothing before the tap", async ({ page }) => {
  test.skip(!config.video, "kit.config.json has no video");
  const asked: string[] = [];
  await page.route(/youtube|ytimg|googlevideo/, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>player</title>" });
  });
  await page.goto("/");
  const box = page.getByTestId("demo-video");
  // the poster's words stay inside the poster, in the longer language on the smallest phone too
  if (narrow()) {
    const size = page.viewportSize()!;
    await page.setViewportSize(NARROW);
    await page.getByRole("button", { name: "BM", exact: true }).click();
    const poster = box.getByRole("button", { name: ms.judge.video });
    const [frame, words] = [(await poster.boundingBox())!, (await poster.getByText(ms.judge.video).boundingBox())!];
    expect(words.y + words.height).toBeLessThanOrEqual(frame.y + frame.height);
    await expectFloor(page);
    await page.getByRole("button", { name: "EN", exact: true }).click();
    await page.setViewportSize(size);
  }
  await box.scrollIntoViewIfNeeded();
  expect(asked).toEqual([]);
  await box.getByRole("button", { name: en.judge.video }).click();
  await expect(box.locator("iframe")).toHaveAttribute("src", /^https:\/\/www\.youtube-nocookie\.com\/embed\/[\w-]{11}\?/);
  await expect(box.locator("iframe")).toHaveAttribute("allowfullscreen", "");
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  await expectFloor(page);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`text on red reads at ${CONTRAST_MIN}:1 or better (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator("main [data-stamp=accent]:visible").first()).toBeVisible();
    for (const mark of ["[data-stamp=accent]", "[data-slot=badge][data-variant=default]"])
      expect(await contrast(page, mark), mark).toBeGreaterThanOrEqual(CONTRAST_MIN);
  });
}
