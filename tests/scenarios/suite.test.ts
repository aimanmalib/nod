import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { FILES, report, runScenario, type Category, type Outcome } from "./run";

// The gate runs this with `npm run suite` (100 % must pass). `npm run suite:evidence` also writes
// evidence/suite/offline-<YYYYMMDDHHMM>.json, the only source for suite numbers in the README, video and deck.

const SIZE: Record<Category, number> = { escalate: 17, resolve: 20, needs_info: 4, teach: 4, followup: 2 };
const TOTAL = Object.values(SIZE).reduce((a, b) => a + b, 0);
const LANGS = ["en", "hi", "hi-Latn", "ms"];
// Tamil (ta, D27) is the second Indian language: two scenarios that reach a manager and two the desk settles alone.
const EXTRA: Partial<Record<Category, string[]>> = { escalate: ["ta"], resolve: ["ta"] };
// Follow-ups that reopen (D34): one in English (a No to the fix check), one in Hindi (a low rating).
const ONLY: Partial<Record<Category, string[]>> = { followup: ["en", "hi"] };
const outcomes: Outcome[] = [];

describe("scenario set", () => {
  test("47 scenarios: 17 escalate · 20 resolve · 4 needs info · 4 teach once · 2 follow-ups that reopen; unique ids; EN, HI, Hinglish and MS in the first four, Tamil in escalate and resolve", () => {
    const all = FILES.flatMap((f) => f.scenarios.map((s) => ({ ...s, category: f.category as Category })));
    expect(all).toHaveLength(TOTAL);
    expect(TOTAL).toBe(47);
    for (const c of Object.keys(SIZE) as Category[]) {
      const these = all.filter((s) => s.category === c);
      expect(these, c).toHaveLength(SIZE[c]);
      expect(new Set(these.map((s) => s.lang)), c).toEqual(new Set(ONLY[c] ?? [...LANGS, ...(EXTRA[c] ?? [])]));
    }
    expect(new Set(all.map((s) => s.id)).size).toBe(TOTAL);
  });
});

for (const f of FILES)
  describe(f.category, () => {
    for (const s of f.scenarios)
      test(`${s.id} (${s.lang})`, async () => {
        const o = await runScenario(s, f.category as Category);
        outcomes.push(o);
        expect(o.failures).toEqual([]);
      });
  });

afterAll(() => {
  const dir = process.env.NOD_SUITE_EVIDENCE;
  if (!dir || outcomes.length !== TOTAL) return;
  const at = new Date();
  let commit: string | null = null;
  try {
    commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
  } catch {}
  const stamp = at.toISOString().replace(/[-:T]/g, "").slice(0, 12);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `offline-${stamp}.json`), JSON.stringify(report(outcomes, at, commit), null, 2) + "\n");
});
