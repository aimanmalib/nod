import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { decideByLink, optionsFor } from "@/src/escalation/decide";
import { signLink } from "@/src/escalation/links";
import { runFunction } from "@/src/kipps/functions";
import { checkSteps, escalationTimeline, pickRequest, requestRows, type EscalationStep } from "@/src/live/escalation";
import { deskCtx, ENV, GUEST, PRIMARY } from "./kipps-fixture";

// W3e: one full escalation of the live run, timed from the server's own records. The desk runs the real path (request_action,
// a decision by link, the guest asking again), then the reader takes the step times from the same database. Steps are the
// config's, so the test follows config/live-run.json instead of pinning names.

const plan = JSON.parse(readFileSync(new URL("../../config/live-run.json", import.meta.url), "utf8")) as {
  window_slack_s: number;
  escalation: { steps: EscalationStep[] };
};
const steps = plan.escalation.steps;
const SINCE = "2000-01-01T00:00:00.000Z";

async function ask(d: ReturnType<typeof deskCtx>) {
  const r = await runFunction(d.ctx, "request_action", {
    booking_code: "NOD-0001",
    type: "late_checkout",
    until_time: "14:00",
    guest_lang: "en",
    ask_en: "late checkout",
    tried: "none",
    phone: GUEST,
  });
  expect(r.body.result).toBe("sent_to_manager");
  await r.later?.();
  return String(r.body.escalation_id);
}

async function decide(d: ReturnType<typeof deskCtx>, id: string) {
  const token = signLink({ escalation_id: id, manager_id: PRIMARY.id }, { secret: ENV.NOD_LINK_SECRET!, ttlMin: 120, now: d.ctx.now() }).token;
  const decided = decideByLink(d.ctx, token, { outcome: "declined", reason: optionsFor(d.ctx, d.ctx.store.get(id)!).reasons[0] });
  expect(decided.ok).toBe(true);
  if (decided.ok) await decided.later();
}

function read(d: ReturnType<typeof deskCtx>, id?: string) {
  const req = pickRequest(d.ctx.db, SINCE, id)!;
  return escalationTimeline(req, steps, requestRows(d.ctx.db, req, SINCE), plan.window_slack_s);
}

describe("live:escalation timeline", () => {
  test("the config's steps are well formed", () => {
    expect(checkSteps(steps)).toEqual([]);
    expect(checkSteps([{ step: "a", event: ["x"], required: true }, { step: "b", fn: ["y"], after: "c", required: true }])).toEqual([
      "step b comes after c, which is not an earlier step",
    ]);
    expect(checkSteps([{ step: "a", required: true }])).toEqual(["step a needs either event or fn"]);
  });

  test("ask → sent → decided 30 s later → guest asks again 60 s later: complete, seconds after the ask", async () => {
    const d = deskCtx();
    const id = await ask(d);
    d.clock.t += 30_000;
    await decide(d, id);
    d.clock.t += 60_000;
    expect((await runFunction(d.ctx, "check_status", { booking_code: "NOD-0001", phone: GUEST })).status).toBe(200);

    const t = read(d);
    expect(t.request).toMatchObject({ id, type: "late_checkout", outcome: "declined" });
    const by = Object.fromEntries(t.steps.map((s) => [s.step, s.after_ask_s]));
    expect(by.decided).toBe(30);
    expect(by.guest_answered).toBe(90);
    expect(t.missing).toEqual([]);
    expect(t.complete).toBe(true);
    expect(JSON.stringify(t)).not.toContain(GUEST.slice(-6));
  });

  test("a status check before the decision is not the answer; no decision = incomplete, decided and guest_answered missing", async () => {
    const d = deskCtx();
    const id = await ask(d);
    d.clock.t += 10_000;
    await runFunction(d.ctx, "check_status", { booking_code: "NOD-0001", phone: GUEST });
    const t = read(d, id);
    expect(t.complete).toBe(false);
    expect(t.missing).toEqual(["decided", "guest_answered"]);
    expect(t.steps.find((s) => s.step === "guest_answered")!.at).toBeNull();
  });

  test("a status check before the decision does not count: ask → check (+10 s) → decided (+30 s) → check (+60 s) answers at 90 s", async () => {
    const d = deskCtx();
    const id = await ask(d);
    d.clock.t += 10_000;
    expect((await runFunction(d.ctx, "check_status", { booking_code: "NOD-0001", phone: GUEST })).status).toBe(200);
    d.clock.t += 20_000;
    await decide(d, id);
    d.clock.t += 60_000;
    expect((await runFunction(d.ctx, "check_status", { booking_code: "NOD-0001", phone: GUEST })).status).toBe(200);

    const by = Object.fromEntries(read(d, id).steps.map((s) => [s.step, s.after_ask_s]));
    expect(by.decided).toBe(30);
    expect(by.guest_answered).toBe(90);
  });

  test("X2a: a call after the decision that did not carry it is not the answer; the request_action that did is", async () => {
    const d = deskCtx();
    const id = await ask(d);
    d.clock.t += 30_000;
    await decide(d, id);
    d.clock.t += 20_000;
    await runFunction(d.ctx, "answer_lookup", { question_en: "wifi password", topic: "wifi" });
    await runFunction(d.ctx, "guest_context", { phone: GUEST });
    expect(read(d, id).missing).toEqual(["guest_answered"]);
    d.clock.t += 40_000;
    const r = await runFunction(d.ctx, "request_action", { booking_code: "NOD-0001", type: "late_checkout", until_time: "14:00", guest_lang: "en", phone: GUEST });
    expect(r.body.answered_request).toBe(id);
    const by = Object.fromEntries(read(d, id).steps.map((s) => [s.step, s.after_ask_s]));
    expect(by.guest_answered).toBe(90);
  });

  test("X2a: a call that carried ANOTHER request's decision is not this request's answer; the one naming this request is", async () => {
    const d = deskCtx();
    const id = await ask(d);
    d.clock.t += 30_000;
    await decide(d, id);
    const row = d.ctx.db.prepare("INSERT INTO function_calls (at, fn, status, result, booking_code, answered) VALUES (?, 'request_action', 200, 'decided', 'NOD-0001', ?)");
    row.run(new Date(d.clock.t + 20_000).toISOString(), `${id}-other`);
    expect(read(d, id).missing).toEqual(["guest_answered"]);
    row.run(new Date(d.clock.t + 60_000).toISOString(), id);
    const by = Object.fromEntries(read(d, id).steps.map((s) => [s.step, s.after_ask_s]));
    expect(by.guest_answered).toBe(90);
  });

  test("no request since the start: none to follow", () => {
    expect(pickRequest(deskCtx().ctx.db, SINCE)).toBeNull();
  });
});
