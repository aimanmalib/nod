import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, test } from "vitest";
import type { FunctionCall } from "@/src/live/calls";
import type { ChatLine } from "@/src/live/conversation";
import { monitorRows } from "@/src/live/monitor";
import { scoreRun, withMonitor, type LivePlan } from "@/src/live/score";
import { deskCtx } from "./kipps-fixture";

// L3 (D62): the live-run reader counts the requests the server-side monitor opened (watch_seen) beside the agent's own
// escalations. The agent's score (functions_correct, rate, escalations.live) never changes because of them.

const T0 = Date.parse("2026-12-19T10:00:00Z");
const iso = (s: number) => new Date(T0 + s * 1000).toISOString();
const plan: LivePlan = {
  ...(JSON.parse(readFileSync(new URL("../../config/live-run.json", import.meta.url), "utf8")) as LivePlan),
  messages: [
    { id: "a", scenario: null, lang: "en", text: "Can I stay until 2 pm?", expect_fn: "request_action", expect: "escalate" },
    { id: "b", scenario: null, lang: "en", text: "The AC is broken", expect_fn: "request_action", expect: "escalate" },
    { id: "c", scenario: null, lang: "en", text: "Need towels", expect_fn: "request_action", expect: "escalate" },
  ],
};
const lines: ChatLine[] = [
  { from: "guest", text: "Can I stay until 2 pm?", at: iso(0) },
  { from: "guest", text: "The AC is broken", at: iso(60) },
  { from: "guest", text: "Need towels", at: iso(120) },
];
const calls: FunctionCall[] = [{ at: iso(2), fn: "request_action", status: 200, result: "sent_to_manager", booking_code: null, sender: null }];

function seed(rows: [number, string, string | null][]) {
  const { ctx } = deskCtx();
  const put = ctx.db.prepare("INSERT INTO watch_seen (key, at, why, escalation_id, created_at) VALUES (?, ?, ?, ?, ?)");
  rows.forEach(([s, why, id], k) => put.run(`k${k}`, iso(s), why, id, iso(s + 30)));
  return ctx.db;
}

describe("live:read monitor escalations", () => {
  test("2 monitor requests + 1 agent escalation: live 1, monitor 2 by why, reached_manager 3; agent score unchanged", () => {
    const db = seed([
      [-600, "offer_reply", "esc-old"], // before the run: not counted
      [60, "offer_reply", "esc-1"],
      [120, "needs_info_no_number", "esc-2"],
      [125, "error_reply", null], // the request could not be opened: not counted
    ]);
    const agent = scoreRun(plan, lines, calls, iso(600));
    const s = withMonitor(agent, monitorRows(db, iso(-5)));
    expect(s.escalations).toEqual({
      planned: 3,
      live: 1,
      extra: 0,
      monitor: 2,
      monitor_by_why: { needs_info_no_number: 1, offer_reply: 1 },
      reached_manager: 3,
    });
    expect([s.functions_correct, s.rate, s.messages]).toEqual([agent.functions_correct, agent.rate, agent.messages]);
    expect(s.functions_correct).toBe(1);
  });

  test("--until cuts rows after the run", () => {
    const db = seed([[60, "offer_reply", "esc-1"], [900, "offer_reply", "esc-2"]]);
    expect(monitorRows(db, iso(-5), iso(600)).map((r) => r.escalation_id)).toEqual(["esc-1"]);
  });

  test("a database from before the monitor (no watch_seen table) gives monitor 0", () => {
    const db = new DatabaseSync(":memory:");
    const s = withMonitor(scoreRun(plan, lines, calls, iso(600)), monitorRows(db, iso(-5)));
    expect(s.escalations).toMatchObject({ live: 1, monitor: 0, monitor_by_why: {}, reached_manager: 1 });
  });
});
