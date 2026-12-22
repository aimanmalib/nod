import { describe, expect, test } from "vitest";
import { runFunction } from "@/src/kipps/functions";
import { fill } from "@/src/kipps/texts";
import { deskCtx, GUEST, phone } from "./kipps-fixture";

// Judge mode by phone (D49). Live run of 18 December: the agent answered «judge mode» from its instructions without calling
// judge_mode, so every request_action came back needs_info (booking code) and none of the five planned escalations happened.
// A request with the sender's number and no booking code now gets that sender's sandbox stay.

type Ctx = ReturnType<typeof deskCtx>["ctx"];
const run = (ctx: Ctx, fn: string, body: unknown) => runFunction(ctx, fn, body);
const refund = (extra: Record<string, unknown> = {}) => ({ type: "refund", amount: "2500", currency: "INR", reason: "tour cancelled", ask_en: "Refund the cancelled tour", lang: "en", ...extra });
const stayOf = (body: Record<string, unknown>) => body.judge_stay as { booking_code: string; last_name: string; room: string; started: boolean };

describe("judge mode by phone", () => {
  test("no booking code + the sender's number → a sandbox stay, the escalation and its decision link in the chat", async () => {
    const { ctx, calls } = deskCtx();
    const r = await run(ctx, "request_action", refund({ phone: GUEST }));
    expect(r.body).toMatchObject({ result: "sent_to_manager", handover: false });
    const stay = stayOf(r.body);
    expect(stay).toMatchObject({ last_name: ctx.nod.judge.last_name, room: ctx.nod.judge.room, started: true });
    expect(stay.booking_code).toMatch(new RegExp(`^${ctx.nod.judge.code_prefix}\\d{4}$`));
    expect(ctx.pms.verify(stay.booking_code, ctx.nod.judge.last_name)).toBeTruthy();
    expect(ctx.pms.room(ctx.nod.judge.room)?.issue).toBe(ctx.nod.judge.seeded_issue);
    expect(String(r.body.decision_link)).toContain(ctx.nod.links.path);
    expect(ctx.store.get(String(r.body.escalation_id))?.booking_code).toBe(stay.booking_code);
    expect(String(r.body.reply).split("\n")[0]).toBe(fill(ctx.langs.en.judge.auto_intro, { code: stay.booking_code, last_name: stay.last_name, room: stay.room }));
    expect(calls).toHaveLength(0);
  });

  test("the same sender keeps one stay and hears the intro once; another sender gets their own", async () => {
    const { ctx } = deskCtx();
    const first = stayOf((await run(ctx, "request_action", refund({ phone: GUEST }))).body);
    const again = await run(ctx, "request_action", { type: "late_checkout", until_time: "13:00", phone: GUEST, lang: "hi" });
    expect(stayOf(again.body)).toMatchObject({ booking_code: first.booking_code, started: false });
    expect(String(again.body.reply)).not.toContain(fill(ctx.langs.hi.judge.auto_intro, { code: first.booking_code, last_name: first.last_name, room: first.room }));
    const other = stayOf((await run(ctx, "request_action", refund({ phone: phone("43") }))).body);
    expect(other.started).toBe(true);
    expect(other.booking_code).not.toBe(first.booking_code);
  });

  test("judge_mode with the number links its stay to the sender", async () => {
    const { ctx } = deskCtx();
    const code = String((await run(ctx, "judge_mode", { lang: "en", phone: GUEST })).body.booking_code);
    expect(stayOf((await run(ctx, "request_action", refund({ phone: GUEST }))).body)).toMatchObject({ booking_code: code, started: false });
  });

  test("a booking code, no number, a guest with no stay whose type needs no booking, or judge.by_phone false → unchanged", async () => {
    const { ctx } = deskCtx();
    const withCode = await run(ctx, "request_action", refund({ phone: GUEST, booking_code: "NOD-0002" }));
    expect(withCode.body.judge_stay).toBeUndefined();
    expect((await run(ctx, "request_action", refund())).body).toMatchObject({ result: "needs_info", missing: ["booking_code"] });
    const safety = await run(ctx, "request_action", { type: "safety", location: "lobby", issue: "smoke", phone: GUEST });
    expect(safety.body.judge_stay).toBeUndefined();
    expect(safety.body.handover).toBe(true);
    // Once the sender has a stay, a request that needs no booking belongs to it (D133).
    const stay = stayOf((await run(ctx, "request_action", refund({ phone: GUEST }))).body);
    const later = await run(ctx, "request_action", { type: "safety", location: "terrace", issue: "smoke", phone: GUEST });
    expect(stayOf(later.body)).toMatchObject({ booking_code: stay.booking_code, started: false });
    expect(later.body.handover).toBe(false);

    const off = deskCtx({ nod: (n) => ({ ...n, judge: { ...n.judge, by_phone: false } }) }).ctx;
    const r = await run(off, "request_action", refund({ phone: GUEST }));
    expect(r.body).toMatchObject({ result: "needs_info", missing: ["booking_code"] });
    expect(r.body.judge_stay).toBeUndefined();
  });

  test("an old judge stay code from earlier in the chat becomes the sender's current stay (live try 11, D101)", async () => {
    const { ctx } = deskCtx();
    const old = String((await run(ctx, "judge_mode", { lang: "en", phone: GUEST })).body.booking_code);
    const decided = await run(ctx, "request_action", refund({ phone: GUEST, booking_code: old }));
    const oldId = String(decided.body.escalation_id);
    ctx.store.decide(oldId, { outcome: "approved", by: "test", choice: "approve" });
    const now = String((await run(ctx, "judge_mode", { lang: "en", phone: GUEST })).body.booking_code);
    expect(now).not.toBe(old);

    const towels = await run(ctx, "request_action", { type: "late_checkout", until_time: "13:00", booking_code: old, phone: GUEST, lang: "en" });
    expect(towels.body.answered_request).toBeUndefined();
    expect(ctx.store.get(String(towels.body.escalation_id))?.booking_code ?? now).toBe(now);
    const asked = await run(ctx, "answer_lookup", { question_en: "zzz unknown", booking_code: old, phone: GUEST, lang: "en" });
    expect(asked.body.answered_request).toBeUndefined();

    // Another sender's number, or a code that is not a judge stay, is kept as passed.
    const other = await run(ctx, "answer_lookup", { question_en: "zzz unknown", booking_code: old, phone: phone("43"), lang: "en" });
    expect(other.body.answered_request).toBe(oldId);
  });
});
