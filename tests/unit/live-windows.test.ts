import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// The window count of the full-escalation tries on WhatsApp is derived from the read-back files, not typed by hand
// (Y3 fix, D99): every try 1..N has its own evidence/live/<YYYYMMDD>-w3e[N]-attempt.json, the latest file lists each try
// exactly once, the count words in its reading match its lists, and the latest end hour of a failed try is quoted in the
// reading and in docs/LIMITS.md. A try that is left out (the sixth, once) turns this red.

const root = new URL("../../", import.meta.url);
const words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];

type Run = { try?: number; from: string; to: string; calls_received: number };
type Try = { try: number; window_utc: string; calls_received: number };
type Attempt = { when_calls_arrived?: { runs_with_every_call_received: Run[]; tries_with_at_most_two_calls_received: Try[]; reading: string } };

const tries = readdirSync(new URL("evidence/live/", root))
  .map((f) => /^\d{8}-w3e(\d*)-attempt\.json$/.exec(f))
  .filter((m): m is RegExpExecArray => m !== null)
  .map((m) => ({ n: m[1] === "" ? 1 : Number(m[1]), file: m[0] }))
  .sort((a, b) => a.n - b.n);
const last = tries[tries.length - 1];
const latest = JSON.parse(readFileSync(new URL(`evidence/live/${last.file}`, root), "utf8")) as Attempt;
const table = latest.when_calls_arrived;
const limits = readFileSync(new URL("docs/LIMITS.md", root), "utf8");
const bullet = limits.split("\n- ").find((b) => b.startsWith("**The full loop on WhatsApp")) ?? "";
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const countBefore = (text: string, noun: RegExp) =>
  words.indexOf((new RegExp(`\\b(\\w+) ${noun.source}`, "i").exec(text)?.[1] ?? "").toLowerCase());

describe("full-escalation try windows", () => {
  test("the read-back files number the tries 1..N with no gap", () => {
    expect(tries.map((t) => t.n)).toEqual(range(last.n));
  });

  test("the latest read-back lists every try exactly once", () => {
    expect(table).toBeDefined();
    const numbers = [
      ...table!.tries_with_at_most_two_calls_received.map((t) => t.try),
      ...table!.runs_with_every_call_received.flatMap((r) => (r.try === undefined ? [] : [r.try])),
    ].sort((a, b) => a - b);
    expect(numbers).toEqual(range(last.n));
  });

  test("the count words in the reading match the lists", () => {
    const failed = table!.tries_with_at_most_two_calls_received.length;
    const all = failed + table!.runs_with_every_call_received.length;
    expect(countBefore(table!.reading, /windows/)).toBe(all);
    expect(countBefore(table!.reading, /tries from/)).toBe(failed);
    expect(countBefore(bullet, /windows are/)).toBe(all);
    expect(countBefore(bullet, /tries from/)).toBe(failed);
  });

  test("the latest end hour of a failed try is quoted in the reading and in LIMITS", () => {
    const ends = table!.tries_with_at_most_two_calls_received.map((t) => /-(\d\d:\d\d)$/.exec(t.window_utc)?.[1] ?? "");
    const latestEnd = ends.sort().at(-1) ?? "";
    expect(latestEnd).toMatch(/^\d\d:\d\d$/);
    expect(table!.reading).toContain(latestEnd);
    expect(bullet).toContain(latestEnd);
  });
});
