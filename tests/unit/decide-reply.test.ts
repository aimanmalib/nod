import { describe, expect, test, vi } from "vitest";
import { optionsFor } from "@/src/escalation/decide";
import { codeFor, codeUntil } from "@/src/escalation/reply-code";
import { decideReplySchema } from "@/src/config/reply-schema";
import { runFunction } from "@/src/kipps/functions";
import { deskCtx, GUEST, phone, PRIMARY } from "./kipps-fixture";

// decide_request (Q3, D100): the duty manager decides by replying «approve <code>» in the bot's chat. Accepted only from a
// listed manager or from the judge-mode chat that opened the request, with the request's own card code, once, before it
// expires, and before decide_reply.wrong_max wrong codes. A guest who types the right code is refused.

type Ctx = ReturnType<typeof deskCtx>["ctx"];
const run = (ctx: Ctx, fn: string, body: unknown) => runFunction(ctx, fn, body);
const late = { type: "late_checkout", until_time: "14:00", ask_en: "check out at 14:00", tried: "none", guest_lang: "en" };

async function escalate(ctx: Ctx, extra: Record<string, unknown> = { booking_code: "NOD-0001", phone: GUEST }) {
  const r = await run(ctx, "request_action", { ...late, ...extra });
  expect(r.body.result, JSON.stringify(r.body)).toBe("sent_to_manager");
  await r.later?.();
  return ctx.store.get(String(r.body.escalation_id))!;
}

const codeOf = (ctx: Ctx, id: string) =>
  codeFor(ctx.store.get(id)!, { secret: ctx.secret, digits: ctx.nod.decide_reply.code_digits, ttlMin: ctx.nod.links.ttl_min });
const wrong = (code: string) => String((Number(code) + 1) % 10_000).padStart(4, "0");
const quiet = () => vi.spyOn(console, "warn").mockImplementation(() => {});

describe("decide_request", () => {
  test("the manager + the card's code = decided, closed, and the guest's update queued", async () => {
    const { ctx } = deskCtx();
    const esc = await escalate(ctx);
    const r = await run(ctx, "decide_request", { choice: "approve", code: codeOf(ctx, esc.id), phone: PRIMARY.phone });
    expect(r.body).toMatchObject({ ok: true, result: "recorded", escalation_id: esc.id, outcome: "approved" });
    expect(typeof r.later).toBe("function");
    expect(ctx.store.get(esc.id)).toMatchObject({ state: "closed", outcome: "approved", decided_by: PRIMARY.id });
    expect(ctx.log.list().filter((e) => e.kind === "decide.reply").at(-1)?.data).toEqual({ outcome: "approved", by: PRIMARY.id });
  });

  test("a guest who types «approve <the right code>» is refused, nothing changes, and it does not count as a wrong code", async () => {
    const spy = quiet();
    const { ctx } = deskCtx();
    const esc = await escalate(ctx);
    const code = codeOf(ctx, esc.id);
    for (let i = 0; i < ctx.nod.decide_reply.wrong_max + 1; i++) {
      const r = await run(ctx, "decide_request", { choice: "approve", code, phone: GUEST });
      expect(r.body).toEqual({ ok: true, result: "not_allowed" });
    }
    expect(ctx.store.get(esc.id)?.state).toBe(esc.state);
    expect(spy.mock.calls.at(-1)?.[0]).toBe("nod: decide_request refused (not_allowed)");
    expect(JSON.stringify(spy.mock.calls)).not.toContain(code);
    // The guest's tries did not lock the request: the manager still decides with the same code.
    expect((await run(ctx, "decide_request", { choice: "approve", code, phone: PRIMARY.phone })).body.result).toBe("recorded");
    spy.mockRestore();
  });

  test("no number, or another judge's chat, is refused too", async () => {
    quiet();
    const { ctx } = deskCtx();
    const esc = await escalate(ctx, { phone: GUEST });
    expect(esc.booking_code?.startsWith(ctx.nod.judge.code_prefix)).toBe(true);
    const code = codeOf(ctx, esc.id);
    for (const p of ["", phone("43")]) expect((await run(ctx, "decide_request", { choice: "approve", code, phone: p })).body.result).toBe("not_allowed");
  });

  test("the judge-mode chat that opened the request still decides it with the request's code", async () => {
    const { ctx } = deskCtx();
    const r = await run(ctx, "request_action", { ...late, phone: GUEST });
    const id = String(r.body.escalation_id);
    const code = codeOf(ctx, id);
    const d = await run(ctx, "decide_request", { choice: "approve", code, phone: GUEST });
    expect(d.body).toMatchObject({ result: "recorded", outcome: "approved" });
    expect(ctx.store.get(id)?.decided_by).toBe("chat");
  });

  test("a wrong code is refused; a used code is refused the second time", async () => {
    quiet();
    const { ctx } = deskCtx();
    const esc = await escalate(ctx);
    const code = codeOf(ctx, esc.id);
    const w = await run(ctx, "decide_request", { choice: "approve", code: wrong(code), phone: PRIMARY.phone });
    expect(w.body).toMatchObject({ result: "wrong_code", reply: ctx.nod.decide_reply.replies.wrong_code });
    expect(ctx.store.get(esc.id)?.state).toBe(esc.state);
    expect((await run(ctx, "decide_request", { choice: "approve", code, phone: PRIMARY.phone })).body.result).toBe("recorded");
    const again = await run(ctx, "decide_request", { choice: "decline", code, phone: PRIMARY.phone });
    expect(again.body.result).not.toBe("recorded");
    expect(ctx.store.get(esc.id)?.outcome).toBe("approved");
  });

  test("the code expires with the link", async () => {
    quiet();
    const { ctx, clock } = deskCtx();
    const esc = await escalate(ctx);
    const code = codeOf(ctx, esc.id);
    clock.t = codeUntil(ctx.store.get(esc.id)!, ctx.nod.links.ttl_min);
    const r = await run(ctx, "decide_request", { choice: "approve", code, phone: PRIMARY.phone });
    expect(r.body).toMatchObject({ result: "expired", reply: ctx.nod.decide_reply.replies.expired });
    expect(ctx.store.get(esc.id)?.decided_at).toBeNull();
  });

  test("after wrong_max wrong codes the request is locked, even for the right code", async () => {
    quiet();
    const { ctx } = deskCtx({ nod: (n) => ({ ...n, decide_reply: { ...n.decide_reply, wrong_max: 3 } }) });
    const esc = await escalate(ctx);
    const code = codeOf(ctx, esc.id);
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await run(ctx, "decide_request", { choice: "approve", code: wrong(code), phone: PRIMARY.phone })).body.result);
    expect(results).toEqual(["wrong_code", "wrong_code", "locked", "locked"]);
    const r = await run(ctx, "decide_request", { choice: "approve", code, phone: PRIMARY.phone });
    expect(r.body).toMatchObject({ result: "locked", reply: ctx.nod.decide_reply.replies.locked });
    expect(ctx.store.get(esc.id)?.decided_at).toBeNull();
  });

  test("change needs an offer the request allows; decline takes the named reason", async () => {
    const { ctx } = deskCtx();
    const a = await escalate(ctx);
    const code = codeOf(ctx, a.id);
    const ask = await run(ctx, "decide_request", { choice: "change", code, phone: PRIMARY.phone });
    expect(ask.body.result).toBe("pick_offer");
    const offer = optionsFor(ctx, a).offers[0];
    const c = await run(ctx, "decide_request", { choice: "change", code, note: offer.replace(/_/g, " "), phone: PRIMARY.phone });
    expect(c.body).toMatchObject({ result: "recorded", outcome: "changed" });
    expect(ctx.store.get(a.id)?.choice).toBe(offer);

    const b = await escalate(ctx, { booking_code: "NOD-0001", phone: GUEST, type: "room_move", reason: "ac", desired_room_type: "deluxe", ask_en: "move me" });
    const reason = optionsFor(ctx, b).reasons.at(-1)!;
    const d = await run(ctx, "decide_request", { choice: "decline", code: codeOf(ctx, b.id), note: reason, phone: PRIMARY.phone });
    expect(d.body).toMatchObject({ result: "recorded", outcome: "declined" });
    expect(ctx.store.get(b.id)?.choice).toBe(reason);
  });

  // D114: two live tries of deciding by a reply never reached this function, so no text the bot sends asks for one.
  const INVITE = /reply here|\breply\b[^.]{0,20}\bapprove\b/i;

  test("the judge-mode reply carries the decision link and asks for no typed decision", async () => {
    const { ctx } = deskCtx();
    const r = await run(ctx, "request_action", { ...late, phone: GUEST });
    const reply = String(r.body.reply);
    expect(reply).toContain(String(r.body.decision_link));
    expect(reply).not.toMatch(INVITE);
    expect(reply).not.toContain(codeOf(ctx, String(r.body.escalation_id)));
    expect(reply).toBe(reply.trimEnd());
  });

  test("the manager's inbox asks for the link, not for a typed decision", async () => {
    const { ctx } = deskCtx();
    await escalate(ctx);
    const reply = String((await run(ctx, "manager_inbox", { phone: PRIMARY.phone })).body.reply);
    expect(reply).toContain(ctx.nod.links.path);
    expect(reply).not.toMatch(INVITE);
  });

  test("code_line is empty, or a text that carries {code}", () => {
    const { ctx } = deskCtx();
    const at = (code_line: string) => decideReplySchema.safeParse({ ...ctx.nod.decide_reply, code_line }).success;
    expect([at(""), at("Code: {code}"), at("no slot")]).toEqual([true, true, false]);
  });

  test("the manager's inbox prints each request's code next to its link", async () => {
    const { ctx } = deskCtx();
    const esc = await escalate(ctx);
    const r = await run(ctx, "manager_inbox", { phone: PRIMARY.phone });
    expect(String(r.body.reply).split("\n")[1]).toContain(`(code ${codeOf(ctx, esc.id)})`);
  });
});
