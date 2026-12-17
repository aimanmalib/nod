import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { SUITE_FILE } from "@/src/board/evidence";

test("the home page draws the same suite file as the live desk", () => {
  expect(readFileSync("components/home/evidence.tsx", "utf8")).toContain(`@/${SUITE_FILE}`);
});
