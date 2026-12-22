import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";
import { E2E_ENV } from "../../playwright.config";
import { en, expectFloor, fill, ms } from "./helpers";

// Earlier test runs on /board (Z9, D93): a request last changed before config/nod.json board.archive_before leaves the lanes
// and sits in a closed group a visitor can open. The request is written straight into the e2e server's SQLite file, an hour
// before the configured date, so the owner's date is read, not pinned. No archive date configured = nothing to test.

const before = (JSON.parse(readFileSync("config/nod.json", "utf8")) as { board: { archive_before: string | null } }).board.archive_before;
const ID = "esc_e2earchive0001";

test.beforeAll(async ({ request }) => {
  test.skip(!before, "config/nod.json board.archive_before is null");
  // One read so the server has opened (and migrated) its database before the row goes in.
  expect((await request.get("/api/board")).ok()).toBe(true);
  const db = new DatabaseSync(join(E2E_ENV.NOD_DATA_DIR, "nod.db"));
  const at = new Date(Date.parse(before!) - 60 * 60_000).toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO escalations (id, type, priority, state, outcome, dedupe_key, ask_en, sent_at, created_at, updated_at)
     VALUES (?, 'human_request', 'P2', 'expired', 'stay_open', 'e2e-archive', 'Speak to a person', ?, ?, ?)`,
  ).run(ID, at, at, at);
  db.close();
});

test("an earlier test run sits in a closed group, opens on tap, and nothing overflows at 320 px", async ({ page }) => {
  await page.goto("/board");
  const group = page.getByTestId("board-archive");
  await expect(group).toBeVisible();
  await expect(group.getByText(en.live.archive.title)).toBeVisible();
  await expect(group.locator("ol")).toBeHidden();
  await group.locator("summary").click();
  await expect(group.locator("ol > *")).toHaveCount(1);
  // the count, and how many nobody answered, stays in view under the title
  await expect(group.getByTestId("board-archive-count")).toHaveText(fill(en.live.archive.count, { n: 1, unanswered: 1 }));
  await expect(page.locator("[data-lane] [data-testid=board-archive]")).toHaveCount(0);
  await expectFloor(page);

  await page.setViewportSize({ width: 320, height: 720 });
  await page.getByRole("button", { name: "BM", exact: true }).click();
  await expect(group.getByText(ms.live.archive.title)).toBeVisible();
  await expectFloor(page);
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/board-archive-${test.info().project.name}.png`, fullPage: true });
});
