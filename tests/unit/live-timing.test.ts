import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { keepReplies, type MessageResult, type RunScore } from "@/src/live/score";
import { summariseTiming } from "@/src/live/timing";

// W3a (D55): how fast Nod answered in a live run, and reply times kept across read-backs every 4 sends.

const plan = JSON.parse(readFileSync("config/live-run.json", "utf8")) as { function_ms_limit: number };

describe("summariseTiming", () => {
  test("median, p95 (nearest rank), max and the count over the limit; untimed rows are counted but not measured", () => {
    const rows = [120, 80, 6100, 40, 200, null, undefined].map((ms) => ({ ms }));
    expect(summariseTiming(rows, 5000)).toEqual({ calls: 7, timed: 5, median_ms: 120, p95_ms: 6100, max_ms: 6100, limit_ms: 5000, over_limit: 1 });
    expect(summariseTiming([{ ms: 10 }, { ms: 30 }], 5000).median_ms).toBe(20);
  });

  test("no timed rows = empty figures, nothing over the limit", () => {
    expect(summariseTiming([{ ms: null }], 5000)).toMatchObject({ calls: 1, timed: 0, median_ms: null, p95_ms: null, over_limit: 0 });
  });

  test("the limit comes from config/live-run.json as a whole number of milliseconds", () => {
    expect(Number.isInteger(plan.function_ms_limit) && plan.function_ms_limit > 0).toBe(true);
  });
});

const msg = (id: string, first_reply_s: number | null, sent = true): MessageResult => ({
  id, scenario: null, lang: "en", expect_fn: "answer_lookup", expect: "resolve", sent, called: [], correct: false, first_reply_s, escalated: false,
});
const run = (since: string, messages: MessageResult[]): RunScore & { since: string } => ({
  since, sent: messages.length, planned: messages.length, functions_correct: 0, rate: 0, meets_target: false, median_first_reply_s: null,
  escalations: { planned: 0, live: 0, extra: 0 }, messages,
});

describe("keepReplies", () => {
  const S = "2026-12-19T10:00:00.000Z";

  test("a reply time an earlier read of the same run saw is kept when the later read lost it; the median follows", () => {
    const prev = run(S, [msg("lr-01", 4), msg("lr-02", 8), msg("lr-03", null, false)]);
    const next = run(S, [msg("lr-01", null), msg("lr-02", 6), msg("lr-03", 12)]);
    const r = keepReplies(JSON.parse(JSON.stringify(prev)), next);
    expect(r.messages.map((m) => m.first_reply_s)).toEqual([4, 6, 12]);
    expect(r.replies_kept).toEqual(["lr-01"]);
    expect(r.median_first_reply_s).toBe(6);
  });

  test("another run (other since), no earlier file, or a message not sent: nothing is carried over", () => {
    const next = run(S, [msg("lr-01", null), msg("lr-02", null, false)]);
    expect(keepReplies(run("2026-12-18T09:00:00.000Z", [msg("lr-01", 4)]), next).replies_kept).toEqual([]);
    expect(keepReplies(null, next).messages[0].first_reply_s).toBeNull();
    expect(keepReplies(run(S, [msg("lr-02", 9)]), next).messages[1].first_reply_s).toBeNull();
  });
});
