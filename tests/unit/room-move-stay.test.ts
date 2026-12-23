import { describe, expect, test } from "vitest";
import { runFunction } from "@/src/kipps/functions";
import { decideAs, decideByLink, optionsFor } from "@/src/escalation/decide";
import { deskCtx, GUEST } from "./kipps-fixture";

// The first example message on the site («AC kharab hai, room badal do») names no room type. A guest who names none asks for a room
// like the one they have, so the desk must not ask back which type.

type Desk = ReturnType<typeof deskCtx>;
const run = async (d: Desk, fn: string, body: Record<string, unknown>) => (await runFunction(d.ctx, fn, body)).body;
const MOVE = { type: "room_move", ask_en: "The AC is broken, wants another room", tried: "none", lang: "hi-Latn", guest_text: "AC kharab hai, room badal do" };

describe("a room move that names no room type", () => {
  test("a judge's stay: no question back about the type", async () => {
    const d = deskCtx();
    await run(d, "judge_mode", { lang: "en", phone: GUEST });
    const r = await run(d, "request_action", { ...MOVE, phone: GUEST });
    expect(r.result).not.toBe("needs_info");
  });
  test("a guest with a booking code", async () => {
    const d = deskCtx();
    const r = await run(d, "request_action", { ...MOVE, booking_code: "NOD-0001" });
    expect(r.result).not.toBe("needs_info");
  });
});

describe("«any» names no room type (live, 23 December, D153)", () => {
  const move = async (desired_room_type: string) => {
    const d = deskCtx();
    return run(d, "request_action", { ...MOVE, booking_code: "NOD-0001", details: { reason: "AC kharab hai", desired_room_type } });
  };
  test("any, Any_Room and same are settled like a move with no type named", async () => {
    const d = deskCtx();
    const plain = await run(d, "request_action", { ...MOVE, booking_code: "NOD-0001" });
    expect(plain.result).toBe("done");
    for (const w of ["any", "Any_Room", " same "]) expect((await move(w)).result, w).toBe("done");
  });
  test("a type the guest did name still goes to the manager", async () => {
    expect((await move("deluxe")).result).toBe("sent_to_manager");
  });
});

describe("guest_context carries a decision the guest has not heard", () => {
  test("once, after the manager approved", async () => {
    const d = deskCtx();
    await run(d, "judge_mode", { lang: "en", phone: GUEST });
    const r = await run(d, "request_action", { type: "late_checkout", until_time: "15:00", ask_en: "Late checkout", tried: "none", lang: "en", phone: GUEST });
    const token = String(r.decision_link).split("/d/")[1];
    decideByLink(d.ctx, decodeURIComponent(token), { outcome: "approved" } as never);
    const a = await run(d, "guest_context", { phone: GUEST });
    const b = await run(d, "guest_context", { phone: GUEST });
    expect(a.reply).toBeTruthy();
    expect(b.reply).toBeUndefined();
  });

  const late = { type: "late_checkout", ask_en: "Late checkout", tried: "none", lang: "en", phone: GUEST };
  const ask = async (d: Desk, extra: Record<string, unknown>) => String((await run(d, "request_action", { ...late, ...extra })).escalation_id);

  test("declined: the refusal, not «closed»", async () => {
    const d = deskCtx();
    await run(d, "judge_mode", { lang: "en", phone: GUEST });
    const id = await ask(d, { until_time: "15:00" });
    decideAs(d.ctx, id, { outcome: "declined", reason: optionsFor(d.ctx, d.ctx.store.get(id)!).reasons[0] }, "chat");
    const r = await run(d, "guest_context", { phone: GUEST });
    expect(r).toMatchObject({ answered_request: id, decision: "declined" });
    expect(String(r.reply)).toContain(d.ctx.langs.en.outcome.declined.split("{")[0].trim());
    expect((await run(d, "guest_context", { phone: GUEST })).reply).toBeUndefined();
  });

  test("ran out: the default the guest got, once", async () => {
    const d = deskCtx();
    await run(d, "judge_mode", { lang: "en", phone: GUEST });
    const id = await ask(d, { until_time: "15:00" });
    d.clock.t += 24 * 3_600_000;
    for (let i = 0; i < 10 && d.ctx.store.get(id)!.state !== "expired"; i++) await d.ctx.sla.tick();
    expect(d.ctx.store.get(id)!.state).toBe("expired");
    const r = await run(d, "guest_context", { phone: GUEST });
    expect(r.answered_request).toBe(id);
    expect(r.reply).toBeTruthy();
    expect((await run(d, "guest_context", { phone: GUEST })).reply).toBeUndefined();
  });

  test("two decided requests: one per call, each told once", async () => {
    const d = deskCtx();
    await run(d, "judge_mode", { lang: "en", phone: GUEST });
    const a = await ask(d, { until_time: "15:00" });
    const b = await ask(d, { type: "refund", amount: 2500, currency: "INR", reason: "tour cancelled" });
    for (const id of [a, b]) {
      decideAs(d.ctx, id, { outcome: "declined", reason: optionsFor(d.ctx, d.ctx.store.get(id)!).reasons[0] }, "chat");
      d.clock.t += 1_000;
    }
    const told = [await run(d, "guest_context", { phone: GUEST }), await run(d, "guest_context", { phone: GUEST }), await run(d, "guest_context", { phone: GUEST })];
    expect(told.map((r) => r.answered_request)).toEqual([b, a, undefined]);
  });
});
