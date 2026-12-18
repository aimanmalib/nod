import { describe, expect, test } from "vitest";
import { decideByLink, optionsFor } from "@/src/escalation/decide";
import { signLink } from "@/src/escalation/links";
import { runFunction } from "@/src/kipps/functions";
import { statusReply } from "@/src/kipps/functions/status";
import { deskCtx, ENV, GUEST, PRIMARY, settle } from "./kipps-fixture";

// The decision page's one write path (PRD §5.4, §5.5 steps 6–7): link used once, decision recorded, offer done in the mock
// property system, request closed, guest told on nod_request_status_<lang>. Offers and reasons are read from the policy
// config the fixture loads, so an owner's edit of the offer list does not turn these red.

type Desk = ReturnType<typeof deskCtx>;

async function open(d: Desk, body: Record<string, unknown>) {
  const r = await runFunction(d.ctx, "request_action", { booking_code: "NOD-0001", ask_en: "please decide", tried: "the rules", phone: GUEST, ...body });
  expect(r.body.result).toBe("sent_to_manager");
  await r.later?.();
  return d.ctx.store.get(String(r.body.escalation_id))!;
}

const link = (d: Desk, id: string, manager = PRIMARY.id, ttlMin = 120) =>
  signLink({ escalation_id: id, manager_id: manager }, { secret: ENV.NOD_LINK_SECRET!, ttlMin, now: d.ctx.now() }).token;

const roomMove = { type: "room_move", reason: "ac", desired_room_type: "deluxe" };
const refund = { type: "refund", amount: "2500", currency: "INR", reason: "tour cancelled" };
const sends = (d: Desk) => d.calls.filter((c) => c.url.endsWith(d.ctx.nod.kipps.paths.send_template));

describe("decideByLink", () => {
  test("Approve carries out the suggestion: an upgrade room for the rest of the stay, closed, guest told once", async () => {
    const d = deskCtx();
    const esc = await open(d, roomMove);
    const { suggest } = optionsFor(d.ctx, esc);
    expect(suggest).toBeTruthy();
    const before = d.ctx.pms.booking("NOD-0001")!;
    const r = decideByLink(d.ctx, link(d, esc.id), { outcome: "approved" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.esc).toMatchObject({ state: "closed", outcome: "approved", choice: suggest, decided_by: PRIMARY.id });
    const after = d.ctx.pms.booking("NOD-0001")!;
    expect(after.room).not.toBe(before.room);
    expect(after.room_type).not.toBe(before.room_type);
    const n = sends(d).length;
    await r.later();
    await settle();
    const update = sends(d).slice(n);
    expect(update).toHaveLength(1);
    expect(update[0].body).toMatchObject({ to: GUEST, template_name: "nod_request_status_en", parameters: { body: [esc.id, statusReply(d.ctx, r.esc)] } });
    const kinds = d.ctx.log.list({ booking: "NOD-0001" }).filter((e) => e.ref === esc.id).map((e) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(["escalation.decided", "escalation.executed", "escalation.closed"]));
  });

  test("a link works once; a second link for the same request finds it decided", async () => {
    const d = deskCtx();
    const esc = await open(d, refund);
    const token = link(d, esc.id);
    expect(decideByLink(d.ctx, token, { outcome: "declined", reason: optionsFor(d.ctx, esc).reasons[0] }).ok).toBe(true);
    expect(decideByLink(d.ctx, token, { outcome: "taken_over" })).toEqual({ ok: false, error: "already_decided" });
    expect(decideByLink(d.ctx, link(d, esc.id), { outcome: "taken_over" })).toEqual({ ok: false, error: "already_decided" });
  });

  test("Change refunds the chosen counter-offer in the mock payments; Decline needs a listed reason", async () => {
    const d = deskCtx();
    const esc = await open(d, refund);
    const o = optionsFor(d.ctx, esc);
    const half = o.offers.find((x) => x.endsWith("_half"));
    expect(half).toBeTruthy();
    expect(decideByLink(d.ctx, link(d, esc.id), { outcome: "declined", reason: "not-a-reason" })).toEqual({ ok: false, error: "bad_choice" });
    expect(decideByLink(d.ctx, link(d, esc.id), { outcome: "changed", offer: o.suggest ?? "x" })).toEqual({ ok: false, error: "bad_choice" });
    const r = decideByLink(d.ctx, link(d, esc.id), { outcome: "changed", offer: half! });
    expect(r.ok && r.esc).toMatchObject({ outcome: "changed", choice: half, state: "closed" });
    const refunds = d.w.pay.list("NOD-0001").filter((p) => p.kind === "refund");
    expect(refunds.map((p) => p.amount)).toEqual([1250]);
  });

  test("Take over closes the request and check_status tells the agent to hand over", async () => {
    const d = deskCtx();
    const esc = await open(d, refund);
    const r = decideByLink(d.ctx, link(d, esc.id), { outcome: "taken_over" });
    expect(r.ok && r.esc).toMatchObject({ outcome: "taken_over", state: "closed" });
    const s = await runFunction(d.ctx, "check_status", { escalation_id: esc.id });
    expect(s.body).toMatchObject({ handover: true, outcome: "taken_over" });
  });

  test("an expired, forged or foreign link changes nothing", async () => {
    const d = deskCtx();
    const esc = await open(d, refund);
    const old = link(d, esc.id, PRIMARY.id, 1);
    d.clock.t += 2 * 60_000;
    expect(decideByLink(d.ctx, old, { outcome: "taken_over" })).toEqual({ ok: false, error: "expired" });
    const [body] = link(d, esc.id).split(".");
    expect(decideByLink(d.ctx, `${body}.AAAA`, { outcome: "taken_over" })).toEqual({ ok: false, error: "bad_signature" });
    expect(d.ctx.store.get(esc.id)?.state).not.toBe("closed");
  });

  test("no upgrade room left → nothing decided and the link still works for another answer", async () => {
    const d = deskCtx();
    const esc = await open(d, roomMove);
    for (const room of d.ctx.pms.rooms()) if (room.type !== "standard") d.ctx.pms.reportIssue(room.number, "water");
    const token = link(d, esc.id);
    expect(decideByLink(d.ctx, token, { outcome: "approved" })).toEqual({ ok: false, error: "no_room" });
    expect(d.ctx.store.get(esc.id)?.outcome).toBeNull();
    const reason = optionsFor(d.ctx, esc).reasons[0];
    expect(decideByLink(d.ctx, token, { outcome: "declined", reason }).ok).toBe(true);
  });

  test("a new question: the answer is saved for the next guest unless unticked; an empty answer is refused", async () => {
    const d = deskCtx();
    const esc = await open(d, { type: "unknown_question", question_en: "Can I bring my dog?", topic: "pets", ask_en: "Can I bring my dog?" });
    expect(optionsFor(d.ctx, esc)).toMatchObject({ answer: true, suggest: null });
    const token = link(d, esc.id);
    expect(decideByLink(d.ctx, token, { outcome: "answered", answer_en: "  ", save: true })).toEqual({ ok: false, error: "empty_answer" });
    const r = decideByLink(d.ctx, token, { outcome: "answered", answer_en: "Small dogs only.", save: true });
    expect(r.ok && r.esc).toMatchObject({ state: "closed", outcome: "approved", choice: "answered" });
    expect(d.ctx.learn.list().map((l) => l.answer_en)).toContain("Small dogs only.");
  });

  test("a Hinglish guest is told on the English template (D-N14), a Hindi guest on the Hindi one", async () => {
    for (const [lang, template] of [["hi-Latn", "nod_request_status_en"], ["hi", "nod_request_status_hi"]] as const) {
      const d = deskCtx();
      const esc = await open(d, { ...refund, lang });
      const r = decideByLink(d.ctx, link(d, esc.id), { outcome: "taken_over" });
      if (!r.ok) throw new Error(r.error);
      const n = sends(d).length;
      await r.later();
      expect(sends(d)[n].body.template_name).toBe(template);
    }
  });
});

describe("errors across route bundles", () => {
  test("a property-system error is recognised by its brand, not its class (each Next bundle has its own copy)", async () => {
    const { isPmsError, PmsError } = await import("@/src/pms/port");
    const { isPaymentError } = await import("@/src/payment/port");
    // What the server action sees when the desk was created by another bundle: same shape, different class object.
    const foreign = Object.assign(new Error("room 301 is taken"), { brand: "nod.pms_error", code: "room_taken" });
    expect(foreign instanceof PmsError).toBe(false);
    expect(isPmsError(foreign)).toBe(true);
    expect(isPmsError(new PmsError("no_room", "x"))).toBe(true);
    expect(isPmsError(new Error("x"))).toBe(false);
    expect(isPaymentError(Object.assign(new Error("x"), { brand: "nod.payment_error" }))).toBe(true);
  });
});
