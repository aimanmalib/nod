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

// The judge-mode sessions (evidence/live/<YYYYMMDD>-judge-loop[-repeat].json) have their own bullet, held to the same rule (D123).
describe("judge-mode sessions in docs/LIMITS.md", () => {
  const sessions = readdirSync(new URL("evidence/live/", root)).filter((f) => /^\d{8}-judge-loop[a-z0-9-]*\.json$/.test(f)).sort();
  const own = limits.split("\n- ").find((b) => b.startsWith("**A judge who repeats «judge mode» in an old chat"));

  test.each(sessions)("%s is cited in the bullet", (f) => {
    expect(own).toContain(`evidence/live/${f}`);
  });

  test("the heading counts the tries that showed no decision link", () => {
    const missed = sessions.filter((f) => !JSON.parse(readFileSync(new URL(`evidence/live/${f}`, root), "utf8")).decision_link_shown);
    expect(own?.split("**")[1]).toContain(`no decision link in ${words[missed.length]} live tries`);
  });
});
