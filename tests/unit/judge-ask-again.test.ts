import { describe, expect, test } from "vitest";
import { runFunction } from "@/src/kipps/functions";
import { deskCtx, GUEST } from "./kipps-fixture";

// D121, from the live session of 21 December (evidence/live/20261221-judge-loop.json): a judge asked for a late checkout again
// in an old chat. The stay's earlier request had run out hours before, so the answer was that old default and no decision link.

type Desk = ReturnType<typeof deskCtx>;
const LATE = { type: "late_checkout", until_time: "14:00", guest_lang: "en", ask_en: "late checkout", tried: "none", phone: GUEST };
const REFUND = { type: "refund", amount: "2500", currency: "INR", reason: "tour cancelled", guest_lang: "en", ask_en: "refund the tour", tried: "none", phone: GUEST };
const ask = async (d: Desk, body: Record<string, unknown>) => (await runFunction(d.ctx, "request_action", body)).body;
const events = (d: Desk, kind: string, ref: unknown) => d.ctx.log.list().filter((e) => e.kind === kind && e.ref === ref);

/** A desk whose chat has one judge stay with one request; FRESH is frozen here, not read from config/nod.json. */
const FRESH = 15;
async function asked(body: Record<string, unknown>) {
  const d = deskCtx({ nod: (n) => ({ ...n, judge: { ...n.judge, decision_fresh_min: FRESH } }) });
  const code = String((await runFunction(d.ctx, "judge_mode", { lang: "en", phone: GUEST })).body.booking_code);
  const first = await ask(d, { ...body, booking_code: code });
  expect(first.result).toBe("sent_to_manager");
  return { d, code, id: String(first.escalation_id) };
}
const expire = (d: Desk, id: string, type: "late_checkout" | "refund", outcome = d.ctx.policy.escalation.types[type].on_expire) =>
  d.ctx.store.move(id, "expired", { outcome, next_due_at: null });

describe("a judge who repeats an ask gets a decision link", () => {
  test("the earlier request ran out long ago → a new request with its link, without the old default", async () => {
    const { d, code, id } = await asked(LATE);
    expire(d, id, "late_checkout", "decline_with_luggage_hold");
    d.clock.t += 11 * 3_600_000;
    const r = await ask(d, { ...LATE, booking_code: code });
    expect(r.result).toBe("sent_to_manager");
    expect(r.escalation_id).not.toBe(id);
    expect(r.answered_request).toBeUndefined();
    expect(String(r.reply).endsWith(".") && String(r.reply).includes(String(r.decision_link))).toBe(true);
    expect(events(d, "guest.superseded", id)).toHaveLength(1);
    expect(events(d, "guest.answered", id)).toHaveLength(0);
    // The old one is not told later either.
    const other = await ask(d, { ...REFUND, booking_code: code });
    expect(other.answered_request).toBeUndefined();
  });

  test("it ran out a moment ago → what happened, then a new request with its link", async () => {
    const { d, code, id } = await asked(LATE);
    expire(d, id, "late_checkout", "decline_with_luggage_hold");
    d.clock.t += 60_000;
    const r = await ask(d, { ...LATE, booking_code: code });
    expect(r).toMatchObject({ result: "sent_to_manager", answered_request: id });
    expect(r.escalation_id).not.toBe(id);
    expect(String(r.reply)).toContain(String(r.decision_link));
  });

  test("the manager decided a moment ago → the decision is still the whole answer; after the limit a new request opens", async () => {
    for (const [min, result] of [[FRESH - 1, "answered"], [FRESH + 1, "sent_to_manager"]] as const) {
      const { d, code, id } = await asked(LATE);
      d.ctx.store.decide(id, { outcome: "declined", by: "chat", choice: null });
      d.ctx.store.move(id, "closed");
      d.clock.t += min * 60_000;
      expect((await ask(d, { ...LATE, booking_code: code })).result).toBe(result);
    }
  });

  test("the request is still open → the same request, with its link again", async () => {
    const { d, code, id } = await asked(REFUND);
    d.clock.t += 60_000;
    const r = await ask(d, { ...REFUND, booking_code: code });
    expect(r).toMatchObject({ result: "duplicate", escalation_id: id });
    expect(String(r.reply)).toContain(String(r.decision_link));
    expect(String(r.reply)).not.toContain(id);
  });
});

describe("any other guest", () => {
  const own = { ...LATE, booking_code: "NOD-0001" };
  test("hears the default first, however old; asked once more, a new request opens instead of «already with the manager»", async () => {
    const d = deskCtx();
    const id = String((await ask(d, own)).escalation_id);
    expire(d, id, "late_checkout", "decline_with_luggage_hold");
    d.clock.t += 11 * 3_600_000;
    expect(await ask(d, own)).toMatchObject({ result: "answered", answered_request: id });
    const again = await ask(d, own);
    expect(again.result).toBe("sent_to_manager");
    expect(again.escalation_id).not.toBe(id);
    expect(again.decision_link).toBeUndefined();
  });

  test("a duplicate carries no link, and a request that stays open after its time is still a duplicate", async () => {
    const d = deskCtx();
    const id = String((await ask(d, { ...REFUND, booking_code: "NOD-0001" })).escalation_id);
    expire(d, id, "refund", "stay_open_until_office_hours");
    d.clock.t += 60_000;
    await ask(d, { ...REFUND, booking_code: "NOD-0001" });
    const r = await ask(d, { ...REFUND, booking_code: "NOD-0001" });
    expect(r).toMatchObject({ result: "duplicate", escalation_id: id });
    expect(r.decision_link).toBeUndefined();
    expect(String(r.reply)).not.toContain("http");
  });
});
