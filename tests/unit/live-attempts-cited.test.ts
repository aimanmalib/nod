import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// Every read-back of a full-escalation try on WhatsApp (evidence/live/<YYYYMMDD>-<tag>-attempt.json) is cited in the
// «full loop» bullet of docs/LIMITS.md, and the attempt count in its heading is not lower than the number of files, so a new
// try cannot be left out of what the entry admits (Y3, ninth try, D98).

const root = new URL("../../", import.meta.url);
const limits = readFileSync(new URL("docs/LIMITS.md", root), "utf8");
const files = readdirSync(new URL("evidence/live/", root)).filter((f) => /^\d{8}-[a-z0-9]+-attempt\.json$/.test(f)).sort();
const bullet = limits.split("\n- ").find((b) => b.startsWith("**The full loop on WhatsApp"));
const words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

describe("full-loop tries in docs/LIMITS.md", () => {
  test("the bullet exists and names a count of attempts", () => {
    expect(bullet).toBeDefined();
    expect(bullet).toMatch(/^\*\*The full loop on WhatsApp: (\w+) attempts/);
  });

  test("the count is at least the number of read-back files", () => {
    const word = /^\*\*The full loop on WhatsApp: (\w+) attempts/.exec(bullet ?? "")?.[1] ?? "";
    expect(words.indexOf(word)).toBeGreaterThanOrEqual(files.length);
  });

  test.each(files)("%s is cited in the bullet", (f) => {
    expect(bullet).toContain(`evidence/live/${f}`);
  });
});
