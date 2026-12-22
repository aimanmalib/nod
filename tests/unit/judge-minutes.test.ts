import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// The first session on v1.0.15 (22 December): its derived numbers follow its own times, and LIMITS says what it did not reach: the
// rating was not saved, no follow-up came, the photo opened nothing (D143).

const root = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
const file = "evidence/live/20261222-judge-minutes-attempt.json";
type Silence = { from: string; to: string; minutes: number; followup_arrived: boolean };
const d = JSON.parse(read(file)) as {
  first_minutes: { messages: { text: string; called: string[] }[]; asked_at: string; approved_at: string; seconds_ask_to_approval: number; rating_saved: boolean };
  quiet: { silences: Silence[] };
};
const seconds = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 1000;
const bullet = (start: string) => {
  const b = read("docs/LIMITS.md").split("\n- ").find((x) => x.startsWith(start));
  expect(b, start).toBeDefined();
  return b!.replace(/\s+/g, " ");
};

describe("the first session on v1.0.15", () => {
  test("the seconds to the approval come from its two times, and LIMITS says the rating was lost", () => {
    const f = d.first_minutes;
    expect(Math.round(seconds(f.asked_at, f.approved_at))).toBe(f.seconds_ask_to_approval);
    expect(f.messages.some((m) => m.called.includes("record_csat"))).toBe(f.rating_saved);
    const b = bullet("**A judge's first minutes, 22 December");
    expect(b).toContain(file);
    expect(b).toContain(`${f.seconds_ask_to_approval} seconds after the ask`);
    expect(b).toContain("not saved");
  });

  test("each silence is as long as its times say, and LIMITS quotes all of them with no follow-up", () => {
    const min = d.quiet.silences.map((s) => s.minutes);
    for (const s of d.quiet.silences) {
      expect(Math.floor(seconds(s.from, s.to) / 60)).toBe(s.minutes);
      expect(s.followup_arrived).toBe(false);
    }
    expect(bullet("**A guest who stays quiet is not told.**")).toContain(`${min.slice(0, -1).join(", ")} and ${min.at(-1)} minutes`);
  });
});
