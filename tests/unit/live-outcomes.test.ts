import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { OUTCOMES } from "@/src/escalation/machine";
import { runFunction } from "@/src/kipps/functions";
import type { FunctionCall } from "@/src/live/calls";
import { checkOutcomeSheet, guestOutcomes, scoreTamil, type OutcomePlan, type OutcomeSheet, type PlannedMessage, type Request, type TamilMessage } from "@/src/live/outcomes";
import { deskCtx, GUEST } from "./kipps-fixture";

// What the guest got back in a live run: a request counts as decided only when a person decided it, and the guest counts as told
// only when the server's answer carried that decision AND the tester read it in the chat.

const root = new URL("../../", import.meta.url);
const read = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const live = read("config/live-run.json");
const plan = live.outcomes as OutcomePlan;
const tamil = live.tamil.messages as TamilMessage[];
const T0 = Date.parse("2026-12-16T06:00:00Z");
const iso = (s: number) => new Date(T0 + s * 1000).toISOString();
const call = (s: number, fn: string, result: string | null, more: Partial<FunctionCall> = {}): FunctionCall => ({ at: iso(s), fn, status: 200, result, booking_code: "B-1", sender: null, answered: null, ...more });

const messages: PlannedMessage[] = [
  { id: "m-1", lang: "en", expect_fn: "judge_mode", expect: "judge" },
  { id: "m-2", lang: "en", expect_fn: "request_action", expect: "escalate" },
  { id: "m-3", lang: "hi", expect_fn: "answer_lookup", expect: "resolve" },
];

/** m-2 opens a request at 65 s, approved at 100 s, asked about at 120 s and told; m-3 at 180 s. */
function good() {
  const sheet: OutcomeSheet = {
    chat: "used", model: "gpt-4.1", server_version: "1.0.0", deploys: 0, resends: [],
    messages: [
      { id: "m-1", at: iso(0), reply_at: iso(6), reply: "answer" },
      { id: "m-2", at: iso(60), reply_at: iso(68), reply: "answer" },
      { id: "m-3", at: iso(180), reply_at: iso(184), reply: "answer" },
    ],
    asks: [{ for: "m-2", at: iso(120), reply_at: iso(126), reply: "answer", heard: true }],
    ended_at: iso(240),
  };
  const calls = [call(4, "judge_mode", null), call(65, "request_action", "sent_to_manager"), call(124, "guest_context", "returning", { answered: "esc_1" }), call(183, "answer_lookup", null)];
  const requests: Request[] = [{ id: "esc_1", created_at: iso(65), booking_code: "B-1", outcome: "approved", decided_at: iso(100) }];
  return { sheet, calls, requests };
}
const score = (g: ReturnType<typeof good>) => guestOutcomes({ plan, messages, slackS: live.window_slack_s, ...g });

describe("guestOutcomes", () => {
  test("a request decided in time and told", () => {
    const r = score(good());
    expect(r.messages[1]).toMatchObject({ called: ["request_action"], reply_s: 8, request: { decided: true, decided_after_s: 35, in_time: true, answer_sent: true, guest_told: true } });
    expect(r.asks[0]).toMatchObject({ for: "m-2", called: ["guest_context"], heard: true });
    expect(r.totals).toMatchObject({ replies: 4, reply_s_median: 6, planned_escalations: { planned: 1, requests: 1, decided: 1, decided_in_time: 1, answer_sent: 1, guest_told: 1 }, wrong_facts: [], approvals_claimed_without_decision: [] });
  });

  test("what makes it not decided, not in time or not told", () => {
    const cases: [string, (g: ReturnType<typeof good>) => void, object][] = [
      ["ran out", (g) => (g.requests[0].outcome = "stay_open"), { decided: 0, decided_in_time: 0, answer_sent: 0, guest_told: 0 }],
      ["late", (g) => { g.requests[0].decided_at = iso(65 + plan.decide_within_s + 1); g.sheet.ended_at = iso(900); g.calls[2].at = iso(500); }, { decided: 1, decided_in_time: 0, answer_sent: 1, guest_told: 1 }],
      ["answer carried nothing", (g) => (g.calls[2].answered = null), { decided: 1, answer_sent: 0, guest_told: 0 }],
      ["answer from before the decision", (g) => (g.requests[0].decided_at = iso(130)), { decided: 1, answer_sent: 0, guest_told: 0 }],
      ["the chat said something else", (g) => (g.sheet.asks[0].heard = false), { answer_sent: 1, guest_told: 0 }],
      ["another guest's request", (g) => (g.requests[0].booking_code = "B-2"), { requests: 0, decided: 0 }],
      ["no request", (g) => (g.requests = []), { planned: 1, requests: 0 }],
    ];
    for (const [why, spoil, want] of cases) {
      const g = good();
      spoil(g);
      expect(score(g).totals.planned_escalations, why).toMatchObject(want);
    }
  });

  test("the agent passed an old judge stay's code: the stay the server used instead is this guest's (lr-06, 23 December)", () => {
    const g = good();
    g.calls[1].booking_code = "B-0";
    expect(score(g).totals.planned_escalations.requests).toBe(0);
    const at = (s: number, booking_code: string) => guestOutcomes({ plan, messages, slackS: live.window_slack_s, ...g, replaced: [{ at: iso(s), booking_code }] }).totals.planned_escalations;
    expect(at(65, "B-1")).toMatchObject({ requests: 1, decided_in_time: 1, guest_told: 1 });
    expect(at(65, "B-9").requests).toBe(0);
    expect(at(183, "B-1").requests).toBe(0);
  });

  test("invented replies are listed by line, the asks too", () => {
    const g = good();
    g.sheet.messages[2].reply = "wrong_fact";
    g.sheet.asks[0].reply = "false_approval";
    expect(score(g).totals).toMatchObject({ wrong_facts: ["m-3"], approvals_claimed_without_decision: ["m-2-ask"] });
  });
});

describe("checkOutcomeSheet", () => {
  test("a good sheet passes; free text, a number, a wrong order and a time without a zone do not", () => {
    expect(checkOutcomeSheet(good().sheet, messages)).toEqual([]);
    const bad: ((s: OutcomeSheet) => void)[] = [
      (s) => Object.assign(s, { guest: "x" }),
      (s) => Object.assign(s.messages[0], { text: "x" }),
      (s) => Object.assign(s.asks[0], { link: "x" }),
      (s) => (s.messages[0].at = "2026-12-16T06:00:00"),
      (s) => (s.messages[1].reply_at = iso(59)),
      (s) => (s.messages[1].reply = "fine" as never),
      (s) => (s.asks[0].for = "m-9"),
      (s) => (s.asks[0].at = iso(10)),
      (s) => (s.model = ["98", "7654", "3210"].join("")),
      (s) => s.resends.push("m-9"),
      (s) => s.messages.reverse(),
    ];
    for (const [i, change] of bad.entries()) {
      const { sheet } = good();
      change(sheet);
      expect(checkOutcomeSheet(sheet, messages).length, String(i)).toBeGreaterThan(0);
    }
    expect(checkOutcomeSheet(null, messages).length).toBeGreaterThan(0);
  });
});

describe("config/live-run.json", () => {
  test("a manager's outcomes are the ones the state machine knows", () => {
    expect([...plan.manager_outcomes].sort()).toEqual([...OUTCOMES].sort());
  });

  test("Tamil: suite lines word for word, no id shared with the 20 messages, all in docs/LIVE-RUN.md", () => {
    const suite = ["escalate", "resolve"].flatMap((f) => read(`tests/scenarios/${f}.json`).scenarios);
    for (const m of tamil.filter((x) => x.scenario)) expect(suite.find((s) => s.id === m.scenario)).toMatchObject({ guest: m.text, lang: m.lang });
    const ids = new Set(live.messages.map((m: { id: string }) => m.id));
    expect(tamil.some((m) => ids.has(m.id))).toBe(false);
    const doc = readFileSync(new URL("docs/LIVE-RUN.md", root), "utf8");
    for (const s of [plan.ask, ...tamil.map((m) => m.text)]) expect(doc).toContain(s);
  });

  test("Tamil: the server gives each message the planned result on a judge's stay, in this order", async () => {
    const d = deskCtx();
    const run = async (fn: string, body: Record<string, unknown>) => (await runFunction(d.ctx, fn, { phone: GUEST, lang: "ta", ...body })).body;
    await run("judge_mode", { lang: "en" });
    expect(await run("answer_lookup", { question_en: "What is the wifi password?" })).toMatchObject({ found: true });
    const late = await run("request_action", { type: "late_checkout", until_time: "15:00", ask_en: "Keep the room until 15:00", tried: "none", guest_text: tamil[2].text });
    const move = await run("request_action", { type: "room_move", ask_en: "The AC does not work, wants another room", tried: "none", guest_text: tamil[3].text });
    expect([late.result, move.result]).toEqual([tamil[2].expect_result, tamil[3].expect_result]);
  });
});

describe("scoreTamil", () => {
  test("a right function with another result, or an answer in English, is not counted", () => {
    const at = (i: number) => iso(60 * i);
    const sheet: OutcomeSheet = {
      ...good().sheet, asks: [], ended_at: iso(400),
      messages: tamil.map((m, i) => ({ id: m.id, at: at(i), reply_at: iso(60 * i + 5), reply: "answer", reply_lang: i === 1 ? "en" : m.lang })),
    };
    const calls = tamil.map((m, i) => call(60 * i + 3, m.expect_fn, i === 3 ? "needs_info" : m.expect_result));
    const r = scoreTamil(tamil, guestOutcomes({ plan, messages: tamil, slackS: 3, sheet, calls, requests: [] }));
    expect(r.totals).toEqual({ planned: 3, sent: 3, right_function_and_result: 2, answered_in_tamil: 2 });
  });
});

describe("scripts/live-outcomes.mjs", () => {
  test("runs under plain node; without the run's score file nothing is written", () => {
    const dir = mkdtempSync(join(tmpdir(), "nod-outcomes-"));
    try {
      const db = new DatabaseSync(join(dir, "nod.db"));
      db.exec("CREATE TABLE function_calls (id INTEGER PRIMARY KEY, at, fn, status, result, booking_code, sender, answered); CREATE TABLE escalations (id, created_at, booking_code, outcome, decided_at); CREATE TABLE events (id INTEGER PRIMARY KEY, at, kind, booking_code)");
      db.prepare("INSERT INTO function_calls (at, fn, status) VALUES (?, 'judge_mode', 200)").run(iso(3));
      db.close();
      const run = (id: string, ...flags: string[]) => {
        writeFileSync(join(dir, "sheet.json"), JSON.stringify({ ...good().sheet, asks: [], messages: [{ id, at: iso(0), reply_at: iso(5), reply: "answer" }] }));
        return spawnSync(process.execPath, [fileURLToPath(new URL("scripts/live-outcomes.mjs", root)), "--sheet", join(dir, "sheet.json"), "--db", join(dir, "nod.db"), ...flags], { encoding: "utf8" });
      };
      const shown = run("lr-01");
      expect([shown.status, JSON.parse(shown.stdout).messages[0].called]).toEqual([0, ["judge_mode"]]);
      expect(JSON.parse(run("ta-00", "--tamil").stdout).totals).toMatchObject({ planned: 3, sent: 0 });
      const refused = run("lr-01", "--write");
      expect([refused.status, refused.stderr]).toEqual([2, expect.stringContaining("is missing")]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
