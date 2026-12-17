import { expect, test, type Page } from "@playwright/test";
import { CHAT_BASE, CHAT_NUMBER } from "../../playwright.config";
import { en, watch } from "./helpers";

// The one-minute judge path (JG14): the WhatsApp chat with "judge mode" typed in, as a link everywhere and as a QR code
// on a wide screen, on the home page and the live desk. It exists only when the server has the agent's number.
const chatHref = `https://wa.me/${CHAT_NUMBER}?text=${encodeURIComponent(en.judge.whatsappText)}`;
const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

test("default server (no number): no chat link and no QR on the home page or the desk", async ({ page }) => {
  const log = watch(page, { polls: ["/api/board"] });
  for (const path of ["/", "/board"]) {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator('a[href^="https://wa.me/"]')).toHaveCount(0);
    await expect(page.getByTestId("chat-qr")).toHaveCount(0);
    await expect(page.getByTestId("judge-chat")).toHaveCount(0);
  }
  log.expectClean();
});

test("home page: the chat link opens WhatsApp with judge mode typed in; the QR shows on a wide screen only", async ({ page }) => {
  const log = watch(page);
  await page.goto(`${CHAT_BASE}/`);
  const link = page.getByTestId("judge-steps").getByRole("link", { name: en.judge.whatsapp });
  await expect(link).toHaveAttribute("href", chatHref);
  await link.scrollIntoViewIfNeeded();
  await expect(link).toBeVisible();
  const qr = page.getByTestId("judge-steps").getByTestId("chat-qr");
  await expect(qr).toHaveAttribute("data-href", chatHref);
  const wide = page.viewportSize()!.width >= 768;
  if (wide) {
    await expect(qr).toBeVisible();
    const box = (await qr.boundingBox())!;
    expect(box.width, "QR large enough for a phone camera at arm's length").toBeGreaterThanOrEqual(112);
  } else {
    await expect(qr).toBeHidden();
  }
  await noSideScroll(page);
  log.expectClean();
});

test("live desk: a judge can put a request on it from their own phone", async ({ page }) => {
  const log = watch(page, { polls: ["/api/board"] });
  await page.goto(`${CHAT_BASE}/board`);
  const block = page.getByTestId("judge-chat");
  await expect(block.getByRole("heading", { name: en.judge.boardChat })).toBeVisible();
  await expect(block).toContainText(en.judge.boardChatBody);
  await expect(block.getByRole("link", { name: en.judge.whatsapp })).toHaveAttribute("href", chatHref);
  const qr = block.getByRole("img", { name: en.judge.qrLabel });
  if (page.viewportSize()!.width >= 768) await expect(qr).toBeVisible();
  else await expect(qr).toBeHidden();
  await noSideScroll(page);
  log.expectClean();
});
