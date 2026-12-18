import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { runFunction } from "@/src/kipps/functions";
import { callsSince, type FunctionCall } from "@/src/live/calls";
import { pickConversation, type ChatLine } from "@/src/live/conversation";
import { checkPlan, scoreRun, type LivePlan } from "@/src/live/score";
import { deskCtx } from "./kipps-fixture";

// The live run (docs/LIVE-RUN.md): the plan in config/live-run.json, the function call log Nod keeps, the Kipps conversation
// reader (fixture in the shape measured on 17 Dec 2026) and the score. Numbers are built from pieces, never written whole.

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8"));
const plan = read("config/live-run.json") as LivePlan;
const suite = new Map<string, { lang: string; guest: string; steps: { fn: string }[] }>(
  ["escalate", "needs-info", "resolve", "teach"].flatMap((f) => read(`tests/scenarios/${f}.json`).scenarios.map((s: { id: string }) => [s.id, s])),
);

describe("config/live-run.json", () => {
  test("is a usable plan: the language mix, enough escalations, judge mode first", () => {
    expect(checkPlan(plan)).toEqual([]);
  });

  test("every message is the guest line of a suite scenario, with the suite's language and first function", () => {
    for (const m of plan.messages.filter((x) => x.scenario !== null)) {
      const s = suite.get(m.scenario!);
      expect(s, m.id).toBeDefined();
      expect([m.text, m.lang, m.expect_fn], m.id).toEqual([s!.guest, s!.lang, s!.steps[0].fn]);
    }
  });

  test("checkPlan names a broken mix", () => {
    const broken = { ...plan, messages: plan.messages.slice(1).map((m) => ({ ...m, expect: "resolve" as const })) };
    expect(checkPlan(broken).join(" | ")).toMatch(/19 messages.*en: 4 messages.*0 escalations.*judge mode/);
  });
});

describe("function_calls", () => {
  test("each call is one row: name, status, result and booking code, no guest text; unknown names and bad bodies too (D55)", async () => {
    const { ctx } = deskCtx();
    const start = ctx.now().toISOString();
    await runFunction(ctx, "lookup_booking", { booking_code: "nod-0002", last_name: "Bravo Kumar", guest_text: "secret words" });
    await runFunction(ctx, "lookup_booking", { booking_code: "NOD-0002" });
    await runFunction(ctx, "no_such_function", {});
    await runFunction(ctx, "Lookup Booking!", {});
    await runFunction(ctx, "answer_lookup", null);
    const rows = callsSince(ctx.db, start);
    expect(rows.map((r) => [r.fn, r.status, r.result, r.booking_code])).toEqual([
      ["lookup_booking", 200, null, "NOD-0002"],
      ["lookup_booking", 400, "missing_parameters", "NOD-0002"],
      ["no_such_function", 404, "unknown_function", null],
      ["?", 404, "unknown_function", null],
      ["answer_lookup", 400, "bad_json", null],
    ]);
    expect(JSON.stringify(rows)).not.toContain("secret");
  });

  test("each row carries the milliseconds Nod took to answer (D55)", async () => {
    const { ctx } = deskCtx();
    const start = ctx.now().toISOString();
    await runFunction(ctx, "answer_lookup", { topic: "wifi", lang: "en" });
    const [row] = callsSince(ctx.db, start);
    expect(Number.isInteger(row.ms)).toBe(true);
    expect(row.ms).toBeGreaterThanOrEqual(0);
    expect(row.ms).toBeLessThan(5000);
  });
});

const phone = (...p: string[]) => p.join(" ");
const GUEST = phone("+91", "90000", "00042");
const T0 = Date.parse("2026-12-18T10:00:00Z");
const naive = (s: number) => new Date(T0 + s * 1000).toISOString().replace("Z", "");
const iso = (s: number) => new Date(T0 + s * 1000).toISOString();

describe("pickConversation", () => {
  test("picks the guest's conversation by number in any format, reads Kipps times as UTC, sorts lines", () => {
    const page = {
      count: 2,
      next: null,
      results: [
        { phone_number: phone("+44", "70000", "000001"), messages: [{ role: "user", content: "other guest", created_at: naive(1) }] },
        {
          phone_number: GUEST.replace(/\s/g, ""),
          has_more_messages: true,
          messages: [
            { role: "assistant", content: "reply", created_at: naive(5) },
            { role: "user", content: "judge mode", created_at: naive(0) },
            { role: "user", content: "no time" },
          ],
        },
      ],
    };
    const c = pickConversation([page], GUEST);
    expect(c).toEqual({
      found: true,
      truncated: true,
      lines: [
        { from: "guest", text: "judge mode", at: iso(0) },
        { from: "agent", text: "reply", at: iso(5) },
      ],
    });
    expect(pickConversation([page], phone("+91", "90000", "00043")).found).toBe(false);
  });
});

describe("scoreRun", () => {
  const small: LivePlan = {
    ...plan,
    per_lang: { en: 4 },
    min_escalate: 1,
    messages: [
      { id: "a", scenario: null, lang: "en", text: "judge mode", expect_fn: "judge_mode", expect: "judge" },
      { id: "b", scenario: null, lang: "en", text: "What's the wifi?", expect_fn: "answer_lookup", expect: "resolve" },
      { id: "c", scenario: null, lang: "en", text: "Can I stay until 2 pm?", expect_fn: "request_action", expect: "escalate" },
      { id: "d", scenario: null, lang: "en", text: "Never sent", expect_fn: "request_action", expect: "resolve" },
    ],
  };
  const lines: ChatLine[] = [
    { from: "guest", text: "Judge  Mode", at: iso(0) },
    { from: "agent", text: "code", at: iso(4) },
    { from: "guest", text: "what's the wifi?", at: iso(60) },
    { from: "agent", text: "wifi", at: iso(66) },
    { from: "guest", text: "Can I stay until 2 pm?", at: iso(120) },
    { from: "agent", text: "asked", at: iso(128) },
  ];
  const call = (s: number, fn: string, result: string | null = null): FunctionCall => ({ at: iso(s), fn, status: 200, result, booking_code: null, sender: null });

  test("matches messages in order, counts the expected function in each window, the first reply and escalations", () => {
    // b's answer_lookup arrives after c was sent: it belongs to c's window, so b is wrong (regression: windows end at the next guest line).
    const calls = [call(2, "judge_mode"), call(63, "lookup_booking"), call(124, "answer_lookup"), call(125, "request_action", "sent_to_manager")];
    const s = scoreRun(small, lines, calls, iso(600));
    expect(s.messages.map((m) => [m.id, m.sent, m.correct, m.first_reply_s, m.escalated])).toEqual([
      ["a", true, true, 4, false],
      ["b", true, false, 6, false],
      ["c", true, true, 8, true],
      ["d", false, false, null, false],
    ]);
    expect(s).toMatchObject({ sent: 3, planned: 4, functions_correct: 2, rate: 0.5, meets_target: false, median_first_reply_s: 6 });
    expect(s.escalations).toEqual({ planned: 1, live: 1, extra: 0 });
  });

  test("a call a few seconds before the guest line (clock skew within window_slack_s) still counts", () => {
    const s = scoreRun(small, lines, [call(-2, "judge_mode")], iso(600));
    expect(s.messages[0].correct).toBe(true);
  });
});

describe("docs/LIVE-RUN.md", () => {
  test("lists every planned message with its id, text and expected function", () => {
    const doc = readFileSync(new URL("../../docs/LIVE-RUN.md", import.meta.url), "utf8");
    for (const m of plan.messages) expect(doc, m.id).toContain(`| ${m.id} | ${m.lang} | ${m.text} | \`${m.expect_fn}\` |`);
  });
});
