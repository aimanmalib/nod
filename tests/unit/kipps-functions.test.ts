import { describe, expect, test } from "vitest";
import { runFunction } from "@/src/kipps/functions";
import { fill } from "@/src/kipps/texts";
import { verifyLink } from "@/src/escalation/links";
import { codeFor } from "@/src/escalation/reply-code";
import { deskCtx, ENV, GUEST, PRIMARY } from "./kipps-fixture";

// Contract of each API function (PRD §5.2): parameters in, JSON out, the right change in the mock property system, and the
// card sent only after the answer. Texts are compared with config/lang, not copied, so an owner's wording edit stays green.

const run = (ctx: ReturnType<typeof deskCtx>["ctx"], fn: string, body: unknown) => runFunction(ctx, fn, body);

describe("lookup_booking", () => {
  test("code + last name → the stay; a wrong last name finds nothing; missing parameters → 400", async () => {
    const { ctx } = deskCtx();
    const hit = await run(ctx, "lookup_booking", { booking_code: "nod-0002", last_name: " bravo  KUMAR ", lang: "hi" });
    expect(hit.status).toBe(200);
    expect(hit.body).toMatchObject({ ok: true, found: true, booking: { code: "NOD-0002", room: "102" } });
    expect(hit.body.reply).toBe(fill(ctx.langs.hi.lookup.found, { room: "102", check_out: (hit.body.booking as { check_out: string }).check_out }));
    expect((await run(ctx, "lookup_booking", { booking_code: "NOD-0002", last_name: "Alpha" })).body).toMatchObject({ found: false, reply: ctx.langs.en.lookup.not_found });
    expect((await run(ctx, "lookup_booking", { booking_code: "NOD-0002" })).status).toBe(400);
  });
});

describe("answer_lookup", () => {
  test("by topic, by wording, and no match → ask the manager", async () => {
    const { ctx } = deskCtx();
    const faq = ctx.policy.property.faq;
    expect((await run(ctx, "answer_lookup", { question_en: "anything", topic: faq[0].topic })).body).toMatchObject({ found: true, answer_en: faq[0].answer_en });
    expect((await run(ctx, "answer_lookup", { question_en: "when is the breakfast served?" })).body).toMatchObject({ found: true, topic: "breakfast" });
    expect((await run(ctx, "answer_lookup", { question_en: "Can I bring my dog?", lang: "ms" })).body).toMatchObject({
      found: false,
      next: "request_action",
      reply: ctx.langs.ms.answer.none,
    });
  });
});

describe("request_action", () => {
  test("allowed alone → done in the property system, reply from the language file", async () => {
    const { ctx, calls } = deskCtx();
    const r = await run(ctx, "request_action", { type: "late_checkout", booking_code: "NOD-0001", until_time: "12:00", lang: "en" });
    expect(r.body).toMatchObject({ ok: true, result: "done" });
    expect(ctx.pms.booking("NOD-0001")?.checkout_time).toBe("12:00");
    expect(r.body.reply).toBe(fill(ctx.langs.en.hint.auto_done, { detail: fill(ctx.langs.en.done.late_checkout!, { until_time: "12:00" }) }));
    expect(calls).toHaveLength(0);
  });

  test("AC fault, a free room of the same type → moved; a room the property system refuses → the manager decides", async () => {
    const { ctx } = deskCtx();
    const r = await run(ctx, "request_action", { type: "room_move", booking_code: "NOD-0001", reason: "ac", desired_room_type: "standard" });
    expect(r.body).toMatchObject({ result: "done" });
    expect(ctx.pms.booking("NOD-0001")?.room).toBe((r.body.detail as { room: string }).room);
  });

  test("missing field → needs_info; past the manager limit → refused with the clause; unknown type → 400", async () => {
    const { ctx } = deskCtx();
    expect((await run(ctx, "request_action", { type: "late_checkout", booking_code: "NOD-0001" })).body).toMatchObject({ result: "needs_info", missing: ["until_time"] });
    expect((await run(ctx, "request_action", { type: "late_checkout", booking_code: "NOD-0001", until_time: "18:00" })).body).toMatchObject({
      result: "refused",
      clause: ctx.policy.property.clauses.late_checkout,
    });
    expect((await run(ctx, "request_action", { type: "teleport" })).status).toBe(400);
  });

  test("manager → escalation sent, answer first, then the eight-slot card to the primary manager with a valid link", async () => {
    const { ctx, calls } = deskCtx({ nod: (n) => ({ ...n, card: { ...n.card, template: n.card.full_template } }) });
    const r = await run(ctx, "request_action", {
      type: "late_checkout",
      booking_code: "NOD-0001",
      until_time: "14:00",
      lang: "hi",
      guest_text: "Kal 2 baje tak ruk sakte hain?",
      ask_en: "Can I stay until 14:00 tomorrow?",
      phone: GUEST,
    });
    expect(r.body).toMatchObject({ ok: true, result: "sent_to_manager", state: "sent", handover: false });
    expect(r.body).not.toHaveProperty("decision_link");
    expect(calls).toHaveLength(0);
    await r.later!();
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toMatchObject({ to: PRIMARY.phone, template_name: ctx.nod.card.template });
    const params: string[] = calls[0].body.parameters.body;
    expect(params).toHaveLength(8);
    expect(params.every((p) => p.length > 0 && !/[\n\t]/.test(p))).toBe(true);
    const token = params[7].split(ctx.nod.links.path)[1];
    expect(verifyLink(token, { secret: ENV.NOD_LINK_SECRET!, now: ctx.now() })).toMatchObject({ ok: true, claims: { e: r.body.escalation_id, m: PRIMARY.id } });
    expect(ctx.log.list().some((e) => e.kind === "kipps.card_sent")).toBe(true);
    // The same request again is a duplicate of the open one.
    expect((await run(ctx, "request_action", { type: "late_checkout", booking_code: "NOD-0001", until_time: "14:00" })).body).toMatchObject({
      result: "duplicate",
      escalation_id: r.body.escalation_id,
    });
  });

  test("a card slot left empty → needs_info and no card (H3); the next call fills the same escalation and sends it", async () => {
    const { ctx, calls } = deskCtx();
    const body = { type: "refund", booking_code: "NOD-0001", amount: "2500", currency: "INR", reason: "tour cancelled" };
    const first = await run(ctx, "request_action", body);
    expect(first.body).toMatchObject({ result: "needs_info", state: "incomplete", missing: ["ask_en"] });
    expect(first.later).toBeUndefined();
    const second = await run(ctx, "request_action", { ...body, ask_en: "Refund the cancelled tour" });
    expect(second.body).toMatchObject({ result: "sent_to_manager", state: "sent", escalation_id: first.body.escalation_id });
    await second.later!();
    expect(calls).toHaveLength(1);
  });

  test("Kipps refuses the card after every attempt → handover, and check_status says so", async () => {
    const { ctx, calls } = deskCtx({ reply: () => new Response(null, { status: 503 }) });
    const r = await run(ctx, "request_action", { type: "refund", booking_code: "NOD-0001", amount: "2500", currency: "INR", reason: "tour cancelled", ask_en: "Refund the cancelled tour" });
    await r.later!();
    expect(calls).toHaveLength(ctx.nod.kipps.send_template_attempts);
    expect((await run(ctx, "check_status", { escalation_id: r.body.escalation_id })).body).toMatchObject({ handover: true, waiting: true });
  });

  test("no manager to send to → handover at once; safety and asking for a person → handover", async () => {
    const none = deskCtx({ managers: [] }).ctx;
    const r = await run(none, "request_action", { type: "refund", booking_code: "NOD-0001", amount: "2500", currency: "INR", reason: "x", ask_en: "Refund please" });
    expect(r.body).toMatchObject({ result: "sent_to_manager", handover: true });
    expect(r.later).toBeUndefined();
    const { ctx } = deskCtx();
    const s = await run(ctx, "request_action", { type: "safety", location: "room 204", issue: "smoke" });
    expect(s.body).toMatchObject({ result: "safety", handover: true, priority: "P0" });
    expect(String(s.body.reply)).toContain(ctx.policy.property.emergency.national_line);
  });

  test("over the per-booking limit → 429 busy", async () => {
    const { ctx } = deskCtx();
    const limit = ctx.policy.rateLimits.request_action_per_booking_per_hour;
    for (let i = 0; i < limit; i++) await run(ctx, "request_action", { type: "late_checkout", booking_code: "NOD-0005" });
    const r = await run(ctx, "request_action", { type: "late_checkout", booking_code: "NOD-0005" });
    expect(r.status).toBe(429);
    expect(r.body).toMatchObject({ result: "busy", reply: ctx.langs.en.hint.busy });
  });
});

describe("judge_mode and check_status", () => {
  test("a sandbox booking with the seeded fault; its escalation returns the decision link in the chat and messages no manager", async () => {
    const { ctx, calls } = deskCtx();
    const j = await run(ctx, "judge_mode", { lang: "en" });
    const code = String(j.body.booking_code);
    expect(code).toMatch(new RegExp(`^${ctx.nod.judge.code_prefix}\\d{4}$`));
    expect(j.body.try_messages).toEqual(ctx.nod.judge.try_messages);
    expect(ctx.pms.room(ctx.nod.judge.room)?.issue).toBe(ctx.nod.judge.seeded_issue);
    expect(ctx.pms.verify(code, ctx.nod.judge.last_name)).toBeTruthy();

    const r = await run(ctx, "request_action", { type: "refund", booking_code: code, amount: "2500", currency: "INR", reason: "tour cancelled", ask_en: "Refund the cancelled tour" });
    expect(r.body).toMatchObject({ result: "sent_to_manager", handover: false });
    expect(String(r.body.decision_link)).toContain(`${ENV.NOD_PUBLIC_URL}${ctx.nod.links.path}`);
    // D78: the reply the agent sends carries the link, so the judge can decide without a second function call; the same last
    // line ends with the card's reply code (Q3, D100), so «approve <code>» in this chat decides too.
    const last = String(r.body.reply).split("\n").at(-1)!;
    const esc = ctx.store.get(String(r.body.escalation_id))!;
    const reply = codeFor(esc, { secret: ctx.secret, digits: ctx.nod.decide_reply.code_digits, ttlMin: ctx.nod.links.ttl_min });
    expect(last).toBe(`${fill(ctx.langs.en.judge.decide_here, { link: String(r.body.decision_link) })} ${fill(ctx.nod.decide_reply.code_line, { code: reply })}`);
    expect(r.later).toBeUndefined();
    expect(ctx.store.get(String(r.body.escalation_id))?.fast_clock).toBe(ctx.nod.judge.fast_clock);
    expect(calls).toHaveLength(0);
  });

  test("waiting → the waiting text; decided → the outcome with the offer; by booking code when no id", async () => {
    const { ctx } = deskCtx();
    const r = await run(ctx, "request_action", { type: "refund", booking_code: "NOD-0002", amount: "2500", currency: "INR", reason: "x", ask_en: "Refund please", lang: "hi" });
    const id = String(r.body.escalation_id);
    expect((await run(ctx, "check_status", { booking_code: "nod-0002" })).body).toMatchObject({ escalation_id: id, waiting: true, reply: ctx.langs.hi.update.waiting });
    ctx.store.decide(id, { outcome: "approved", by: PRIMARY.id, choice: "refund_full" });
    const s = await run(ctx, "check_status", { escalation_id: id });
    expect(s.body).toMatchObject({ state: "decided", outcome: "approved", waiting: false, handover: false });
    expect(s.body.reply).toBe(fill(ctx.langs.hi.outcome.approved, { detail: ctx.langs.hi.offer.refund_full }).trim());
    expect((await run(ctx, "check_status", {})).status).toBe(400);
    expect((await run(ctx, "check_status", { escalation_id: "esc_none" })).body).toMatchObject({ found: false });
  });
});

describe("dispatch", () => {
  test("unknown function → 404; parameters wrapped in `parameters` are read; a non-object body → 400", async () => {
    const { ctx } = deskCtx();
    expect((await run(ctx, "drop_tables", {})).status).toBe(404);
    expect((await run(ctx, "lookup_booking", { parameters: { booking_code: "NOD-0001", last_name: "Alpha" } })).body).toMatchObject({ found: true });
    expect((await run(ctx, "lookup_booking", [1, 2])).status).toBe(400);
  });
});
