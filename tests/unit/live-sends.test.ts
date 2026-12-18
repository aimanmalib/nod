import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { FunctionCall } from "@/src/live/calls";
import type { ChatLine } from "@/src/live/conversation";
import { scoreRun, type LivePlan } from "@/src/live/score";
import { linesFromSends, parseSends } from "@/src/live/sends";

// The send log (D50): the guest side's ids + UTC send times replace the Kipps conversation as the source of the windows, because
// Kipps returns only the last 10 messages of a conversation (evidence/live/20261218-windows.md). Fictional log, fictional times.

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8"));
const plan = read("config/live-run.json") as LivePlan & { voice_note: { id: string; text: string } };
const T0 = Date.parse("2026-12-18T10:00:00Z");
const iso = (s: number) => new Date(T0 + s * 1000).toISOString();
const call = (s: number, fn: string, result: string | null = null): FunctionCall => ({ at: iso(s), fn, status: 200, result, booking_code: null, sender: null });

describe("parseSends", () => {
  test("reads { sends } or a bare array, keeps ids and normalised UTC times", () => {
    const rows = [{ id: "lr-01", at: "2026-12-18T15:30:00+05:30" }, { id: "lr-02", at: iso(90) }];
    expect(parseSends({ sends: rows }, plan)).toEqual([{ id: "lr-01", at: iso(0) }, { id: "lr-02", at: iso(90) }]);
    expect(parseSends(rows, plan)).toHaveLength(2);
  });

  test("names every problem: unknown id, time without a zone, repeat, out of order", () => {
    const bad = [
      { id: "lr-02", at: iso(60) },
      { id: "lr-01", at: iso(30) },
      { id: "nope", at: iso(90) },
      { id: "lr-03", at: "2026-12-18T10:05:00" },
      { id: "lr-02", at: iso(120) },
    ];
    expect(() => parseSends({ sends: bad }, plan)).toThrow(/unknown id "nope".*lr-03.*zone.*sent twice.*lr-01 is not later than lr-02/);
    expect(() => parseSends({ rows: [] }, plan)).toThrow(/expected/);
  });

  test("accepts the voice note id as a window boundary", () => {
    expect(parseSends([{ id: "lr-19", at: iso(0) }, { id: plan.voice_note.id, at: iso(60) }], plan)).toHaveLength(2);
  });
});

describe("scoring from a send log", () => {
  // Twenty sends a minute apart; Kipps still returns only the last few lines (the 10-message limit measured on 18 Dec).
  const sends = plan.messages.map((m, k) => ({ id: m.id, at: iso(k * 60) }));
  const kippsTail: ChatLine[] = [
    { from: "guest", text: plan.messages[19].text, at: iso(19 * 60 + 1) },
    { from: "agent", text: "handing over", at: iso(19 * 60 + 9) },
  ];
  const calls = plan.messages.flatMap((m, k) => (k % 4 === 3 ? [] : [call(k * 60 + 5, m.expect_fn)]));

  test("every logged message gets its window, even where Kipps returned nothing; reply times only where Kipps still has lines", () => {
    const fromKipps = scoreRun(plan, kippsTail, calls, iso(30 * 60));
    expect(fromKipps.sent).toBe(1);
    const s = scoreRun(plan, linesFromSends(plan, sends, kippsTail), calls, iso(30 * 60));
    const skipped = plan.messages.filter((_, k) => k % 4 === 3).length;
    expect(s).toMatchObject({ sent: plan.messages.length, functions_correct: plan.messages.length - skipped });
    expect(s.messages.filter((m) => m.first_reply_s !== null).map((m) => m.id)).toEqual([plan.messages[19].id]);
  });

  test("a call after the next send belongs to the next message (the log, not Kipps, ends the window)", () => {
    const late = [call(65, plan.messages[0].expect_fn)]; // lr-01's call, but after lr-02 was sent at 60 s
    const s = scoreRun(plan, linesFromSends(plan, sends.slice(0, 2), []), late, iso(600));
    expect(s.messages.slice(0, 2).map((m) => [m.id, m.called])).toEqual([
      [plan.messages[0].id, []],
      [plan.messages[1].id, [plan.messages[0].expect_fn]],
    ]);
  });

  test("the voice note in the log closes the window of the message before it", () => {
    const tail = [{ id: plan.messages[18].id, at: iso(0) }, { id: plan.voice_note.id, at: iso(60) }, { id: plan.messages[19].id, at: iso(120) }];
    const s = scoreRun(plan, linesFromSends(plan, tail, []), [call(70, "request_action", "sent_to_manager")], iso(600));
    const byId = new Map(s.messages.map((m) => [m.id, m]));
    expect(byId.get(plan.messages[18].id)!.called).toEqual([]);
    expect(byId.get(plan.messages[19].id)!.called).toEqual([]);
    expect(s.sent).toBe(2);
  });
});
