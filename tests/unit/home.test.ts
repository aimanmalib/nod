import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { SUITE_FILE } from "@/src/board/evidence";

test("the home page draws the same suite file as the live desk", () => {
  expect(readFileSync("components/home/evidence.tsx", "utf8")).toContain(`@/${SUITE_FILE}`);
});

// The "Every submission must show" section claims a proof file for each line; a claim without its file must not reach the page.
test("each must-show line names files that exist and words in both languages", async () => {
  const { existsSync } = await import("node:fs");
  const { demo } = await import("@/lib/config");
  const en = JSON.parse(readFileSync("messages/en.json", "utf8")).must;
  const ms = JSON.parse(readFileSync("messages/ms.json", "utf8")).must;
  expect(demo.mustShow.map((row) => row.id)).toEqual(["contact", "action", "followups", "stage", "voice"]);
  for (const row of demo.mustShow) {
    expect(row.evidence.length).toBeGreaterThan(0);
    for (const file of row.evidence) expect(existsSync(file), file).toBe(true);
    for (const words of [en, ms]) {
      expect(words[row.id], row.id).toBeTruthy();
      expect(words[`${row.id}How`], row.id).toBeTruthy();
      expect(words.state[row.state], row.state).toBeTruthy();
    }
  }
});
