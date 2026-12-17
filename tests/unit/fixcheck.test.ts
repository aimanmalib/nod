import { describe, expect, test } from "vitest";
import { tickCsat } from "@/src/csat/runner";
import { decideByLink, optionsFor } from "@/src/escalation/decide";
import { signLink } from "@/src/escalation/links";
import { FixCheckStore } from "@/src/fixcheck/store";
import { fixCheckTemplate, tickFixChecks } from "@/src/fixcheck/runner";
import { reopenKey } from "@/src/followup/reopen";
import { stageOf } from "@/src/kipps/contacts-stage";
import { runFunction } from "@/src/kipps/functions";
import { fill } from "@/src/kipps/texts";
import { CONTACTS, deskCtx, ENV, GUEST, PRIMARY, settle } from "./kipps-fixture";

// The event-based follow-up and the reopen (JG8, D34): a manager-approved room move or repair asks the guest «Is it working
// now?» fix_check.delay_min later (once, also after a restart); No — or a rating at or below reopen.csat_at_or_below — opens
// the request again one step up in priority unless already P1/P0, with a second card whose «Tried» slot carries the first attempt. Delays, offers,
// priorities and texts are read from config, never pinned. The full eight-slot card is frozen so the «Tried» slot is in it.

type Desk = ReturnType<typeof deskCtx>;

const desk = (o: Parameters<typeof deskCtx>[0] = {}) => deskCtx({ ...o, nod: (n) => ({ ...n, card: { ...n.card, template: n.card.full_template } }) });
const roomMove = { type: "room_move", reason: "ac", desired_room_type: "deluxe" };
const lateCheckout = { type: "late_checkout", until_time: "14:00" };
const sends = (d: Desk) => d.calls.filter((c) => c.url.endsWith(d.ctx.nod.kipps.paths.send_template));
const fixSends = (d: Desk) => sends(d).filter((c) => String(c.body?.template_name).startsWith("nod_fix_check_"));
const kinds = (d: Desk) => d.ctx.log.list().map((e) => e.kind);
const delayMs = (d: Desk) => d.ctx.nod.fix_check.delay_min * 60_000;

async function decided(d: Desk, body: Record<string, unknown>, lang = "en", choose?: (o: ReturnType<typeof optionsFor>) => Parameters<typeof decideByLink>[2]) {
  const r = await runFunction(d.ctx, "request_action", { booking_code: "NOD-0001", ask_en: "please decide", tried: "the rules", phone: GUEST, guest_lang: lang, ...body });
  expect(r.body.result).toBe("sent_to_manager");
  await r.later?.();
  const id = String(r.body.escalation_id);
  const token = signLink({ escalation_id: id, manager_id: PRIMARY.id }, { secret: ENV.NOD_LINK_SECRET!, ttlMin: 120, now: d.ctx.now() }).token;
  const opts = optionsFor(d.ctx, d.ctx.store.get(id)!);
  const out = decideByLink(d.ctx, token, choose ? choose(opts) : { outcome: "approved" });
  expect(out.ok).toBe(true);
  if (out.ok) await out.later();
  return id;
}

/** An approved room move whose fix check went out. */
async function asked(d: Desk, lang = "en") {
  const id = await decided(d, roomMove, lang);
  d.clock.t += delayMs(d);
  expect(await tickFixChecks(d.ctx)).toEqual([id]);
  return id;
}

describe("schedule and send", () => {
  test("an approved move asks once, fix_check.delay_min later, through nod_fix_check_<lang> with the request id", async () => {
    const d = desk();
    const id = await decided(d, roomMove);
    expect(d.ctx.nod.fix_check.on_offers).toContain(d.ctx.store.get(id)!.choice);
    expect(Date.parse(d.ctx.fixChecks.get(id)!.due_at) - d.clock.t).toBe(delayMs(d));
    d.clock.t += delayMs(d) - 1;
    expect(await tickFixChecks(d.ctx)).toEqual([]);
    d.clock.t += 1;
    await Promise.all([tickFixChecks(d.ctx), tickFixChecks(d.ctx)]);
    expect(fixSends(d)).toHaveLength(1);
    expect(fixSends(d)[0].body).toMatchObject({ to: GUEST, template_name: fixCheckTemplate(d.ctx.nod, "en"), parameters: { body: [id] } });
    expect(kinds(d)).toEqual(expect.arrayContaining(["fixcheck.scheduled", "fixcheck.sent"]));
  });

  test("a decline, or an offer outside fix_check.on_offers, asks nothing", async () => {
    const d = desk();
    const declined = await decided(d, roomMove, "en", (o) => ({ outcome: "declined", reason: o.reasons[0] }));
    const late = await decided(d, { ...lateCheckout, booking_code: "NOD-0002" });
    expect(d.ctx.nod.fix_check.on_offers).not.toContain(d.ctx.store.get(late)!.choice);
    expect([d.ctx.fixChecks.get(declined), d.ctx.fixChecks.get(late)]).toEqual([null, null]);
  });

  test("restart: a fresh store on the same database sends what came due while the server was down, once", async () => {
    const d = desk();
    const id = await decided(d, roomMove);
    d.clock.t += delayMs(d) * 3;
    d.ctx.fixChecks = new FixCheckStore(d.ctx.db, d.ctx.log, d.ctx.now);
    expect(await tickFixChecks(d.ctx)).toEqual([id]);
    expect(await tickFixChecks(d.ctx)).toEqual([]);
    expect(fixSends(d)).toHaveLength(1);
  });

  test("judge mode's fast clock shortens the delay like the ladder's", async () => {
    const d = desk();
    const code = String((await runFunction(d.ctx, "judge_mode", { phone: GUEST, lang: "en" })).body.booking_code);
    const r = await runFunction(d.ctx, "request_action", { booking_code: code, ask_en: "move me", tried: "none", phone: GUEST, ...roomMove });
    const id = String(r.body.escalation_id);
    const token = signLink({ escalation_id: id, manager_id: "chat" }, { secret: ENV.NOD_LINK_SECRET!, ttlMin: 120, now: d.ctx.now() }).token;
    expect(decideByLink(d.ctx, token, { outcome: "approved" }).ok).toBe(true);
    expect(Date.parse(d.ctx.fixChecks.get(id)!.due_at) - d.clock.t).toBe(d.ctx.nod.fix_check.delay_min * d.ctx.nod.fast_clock.real_ms_per_minute);
  });
});

/** A decided request whose satisfaction question went out, then rated. */
async function rated(score: number, body: Record<string, unknown> = roomMove) {
  const d = desk();
  const id = await decided(d, body);
  d.clock.t += d.ctx.nod.csat.delay_min * 60_000;
  await tickCsat(d.ctx);
  const r = await runFunction(d.ctx, "record_csat", { escalation_id: id, score });
  await r.later?.();
  return { d, id, r };
}

describe("record_fix_check", () => {
  test("Yes is kept with the thanks text; no second card", async () => {
    const d = desk();
    const id = await asked(d);
    const n = sends(d).length;
    const r = await runFunction(d.ctx, "record_fix_check", { escalation_id: id, answer: "Yes" });
    expect(r.body).toMatchObject({ recorded: true, answer: "yes", reopened: false, message_hint: d.ctx.langs.en.fix_check.thanks });
    await r.later?.();
    expect(sends(d)).toHaveLength(n);
    expect(d.ctx.store.openList()).toEqual([]);
  });

  test("No reopens once at reopen.priority[first]; the second card carries the first attempt; a second No changes nothing", async () => {
    const d = desk();
    const id = await asked(d);
    const first = d.ctx.store.get(id)!;
    const n = sends(d).length;
    const r = await runFunction(d.ctx, "record_fix_check", { escalation_id: id, answer: "no" });
    expect(r.body).toMatchObject({ recorded: true, reopened: true, message_hint: d.ctx.langs.en.fix_check.reopened });
    await r.later?.();
    await settle();
    const again = d.ctx.store.get(String(r.body.escalation_id))!;
    expect(again).toMatchObject({ type: first.type, booking_code: first.booking_code, state: "sent", dedupe_key: reopenKey(id), priority: d.ctx.nod.reopen.priority[first.priority] });
    expect(again.fields.reopened_from).toBe(id);
    const card = sends(d).slice(n);
    expect(card).toHaveLength(1);
    expect(card[0].body.to).toBe(PRIMARY.phone);
    const firstTry = fill(d.ctx.langs.en.offer[first.choice!], first.fields);
    const tried = fill(d.ctx.nod.reopen.tried, { first: firstTry, why: d.ctx.nod.reopen.why.fix_check });
    expect(again.tried).toBe(tried);
    // The card may shorten «Tried», but the reason it came back survives: it comes first.
    expect(card[0].body.parameters.body.join(" ")).toContain(d.ctx.nod.reopen.why.fix_check);
    expect(card[0].body.parameters.body[0]).toBe(fill(d.ctx.nod.reopen.need, { need: `${again.priority}, ${again.type.replace(/_/g, " ")}` }));
    // The offer that did not work is not suggested again.
    expect(optionsFor(d.ctx, again).suggest).not.toBe(first.choice);
    expect(d.ctx.fixChecks.get(id)!.reopened_id).toBe(again.id);
    expect(kinds(d)).toContain("escalation.reopened");

    const second = await runFunction(d.ctx, "record_fix_check", { escalation_id: id, answer: "no" });
    expect(second.body).toMatchObject({ recorded: true, reopened: false });
    expect(d.ctx.store.openList()).toHaveLength(1);
  });

  test("a quick-reply label in the guest's language counts; anything else asks again; an unsent question cannot be answered", async () => {
    const d = desk();
    const id = await asked(d, "hi");
    expect(fixSends(d)[0].body.template_name).toBe(fixCheckTemplate(d.ctx.nod, "hi"));
    const bad = await runFunction(d.ctx, "record_fix_check", { escalation_id: id, answer: "maybe" });
    expect(bad).toMatchObject({ status: 400, body: { error: "bad_answer", message_hint: d.ctx.langs.hi.fix_check.ask_again } });
    const no = await runFunction(d.ctx, "record_fix_check", { escalation_id: id, answer: d.ctx.langs.hi.template.fix_check_buttons[1] });
    expect(no.body).toMatchObject({ answer: "no", reopened: true });
    const late = await decided(d, { ...roomMove, booking_code: "NOD-0002" });
    expect((await runFunction(d.ctx, "record_fix_check", { escalation_id: late, answer: "yes" })).body).toMatchObject({ recorded: false, reason: "no_question" });
    expect((await runFunction(d.ctx, "record_fix_check", { answer: "yes" })).status).toBe(400);
  });

  test("judge mode: the reopened request's decision link comes back in the chat; no manager is messaged", async () => {
    const d = desk();
    const code = String((await runFunction(d.ctx, "judge_mode", { phone: GUEST, lang: "en" })).body.booking_code);
    const r = await runFunction(d.ctx, "request_action", { booking_code: code, ask_en: "move me", tried: "none", phone: GUEST, ...roomMove });
    const id = String(r.body.escalation_id);
    const token = signLink({ escalation_id: id, manager_id: "chat" }, { secret: ENV.NOD_LINK_SECRET!, ttlMin: 120, now: d.ctx.now() }).token;
    expect(decideByLink(d.ctx, token, { outcome: "approved" }).ok).toBe(true);
    d.clock.t += d.ctx.nod.fix_check.delay_min * d.ctx.nod.fast_clock.real_ms_per_minute;
    await tickFixChecks(d.ctx);
    const n = sends(d).length;
    const no = await runFunction(d.ctx, "record_fix_check", { escalation_id: id, answer: "no" });
    await no.later?.();
    expect(no.body).toMatchObject({ reopened: true, decision_link: expect.stringContaining(d.ctx.nod.links.path) });
    expect(sends(d).slice(n).filter((c) => c.body.to === PRIMARY.phone)).toEqual([]);
  });
});

describe("a low rating reopens too", () => {
  test("at or below reopen.csat_at_or_below: saved, reopened once with the score in «Tried»", async () => {
    const low = await rated(1);
    expect(low.d.ctx.nod.reopen.csat_at_or_below).toBeGreaterThanOrEqual(1);
    expect(low.r.body).toMatchObject({ recorded: true, score: 1, reopened: true });
    const again = low.d.ctx.store.get(String(low.r.body.escalation_id))!;
    expect(again.tried).toContain(fill(low.d.ctx.nod.reopen.why.csat, { score: 1 }));
    expect(low.d.ctx.csat.get(low.id)!.score).toBe(1);
  });

  test("above the threshold: thanks, nothing reopened", async () => {
    const high = await rated(5);
    expect(high.d.ctx.nod.reopen.csat_at_or_below).toBeLessThan(5);
    expect(high.r.body).toMatchObject({ recorded: true, reopened: false, message_hint: high.d.ctx.langs.en.csat.thanks });
    expect(high.d.ctx.store.openList()).toEqual([]);
  });
});

describe("reopen boundaries (read from config)", () => {
  const threshold = (d: Desk) => d.ctx.nod.reopen.csat_at_or_below;

  test("a score equal to reopen.csat_at_or_below reopens; one above it does not", async () => {
    const at = threshold(desk());
    expect(at).toBeGreaterThanOrEqual(1);
    expect(at).toBeLessThan(5);
    const edge = await rated(at);
    expect(edge.r.body).toMatchObject({ recorded: true, score: at, reopened: true });
    const above = await rated(at + 1);
    expect(above.r.body).toMatchObject({ recorded: true, score: at + 1, reopened: false });
    expect(above.d.ctx.store.openList()).toEqual([]);
  });

  test("a P2 request comes back one step up: the reopened priority differs from the first", async () => {
    const d = desk();
    const rule = d.ctx.policy.escalation.types.room_move;
    // A reason outside the rule's raise list keeps the room move at its base priority.
    const calm = { ...roomMove, reason: "noise" };
    expect(rule.raise?.in).not.toContain(calm.reason);
    const id = await decided(d, calm);
    const first = d.ctx.store.get(id)!;
    expect(first.priority).toBe(rule.priority);
    d.clock.t += delayMs(d);
    await tickFixChecks(d.ctx);
    const r = await runFunction(d.ctx, "record_fix_check", { escalation_id: id, answer: "no" });
    expect(r.body).toMatchObject({ reopened: true });
    const again = d.ctx.store.get(String(r.body.escalation_id))!;
    expect(again.priority).toBe(d.ctx.nod.reopen.priority[first.priority]);
    expect(again.priority).not.toBe(first.priority);
  });
});

describe("contact stage", () => {
  test("a reopened request reads `reopened` while a manager is asked, then follows its state again", async () => {
    const d = desk();
    const id = await asked(d);
    const r = await runFunction(d.ctx, "record_fix_check", { escalation_id: id, answer: "no" });
    const again = d.ctx.store.get(String(r.body.escalation_id))!;
    expect(stageOf(CONTACTS, again)).toBe(CONTACTS.stage.reopened);
    expect(stageOf(CONTACTS, { ...again, state: "closed" })).toBe(CONTACTS.stage.by_state.closed);
    expect(stageOf(CONTACTS, d.ctx.store.get(id)!)).toBe(CONTACTS.stage.by_state.closed);
    expect(JSON.stringify(d.ctx.log.list())).not.toContain(GUEST);
  });
});
