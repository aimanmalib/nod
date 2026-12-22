import { describe, expect, test } from "vitest";
import { tickCsat } from "@/src/csat/runner";
import { decideAs, optionsFor, type Choice } from "@/src/escalation/decide";
import { runFunction } from "@/src/kipps/functions";
import { deskCtx, FAQ, GUEST, PRIMARY, phone } from "./kipps-fixture";

// T11 (D136): the first time the chat carries a manager's decision, one line under it asks for a rating from 1 to 5. The server
// opens the question then, so record_csat takes a bare number and the template does not ask again.

type Desk = ReturnType<typeof deskCtx>;
const run = async (d: Desk, fn: string, body: Record<string, unknown>) => (await runFunction(d.ctx, fn, body)).body;
const LATE = { booking_code: "NOD-0001", type: "late_checkout", until_time: "14:00", ask_en: "late checkout", tried: "none", phone: GUEST };
const line = (d: Desk, lang = "en") => d.ctx.langs[lang].csat.ask_in_chat;
const asks = (r: Record<string, unknown>, l: string) => String(r.reply ?? "").split(l).length - 1;
const templates = (d: Desk) => d.calls.filter((c) => JSON.stringify(c.body ?? {}).includes("nod_csat_"));

async function decided(d: Desk, extra: Record<string, unknown> = {}, choice?: Choice) {
  const r = await run(d, "request_action", { ...LATE, ...extra });
  const id = String(r.escalation_id);
  const done = decideAs(d.ctx, id, choice ?? { outcome: "declined", reason: optionsFor(d.ctx, d.ctx.store.get(id)!).reasons[0] }, PRIMARY.id);
  expect(done.ok).toBe(true);
  d.clock.t += 1_000;
  return id;
}

describe("the rating line under the decision", () => {
  test.each([
    ["request_action", LATE],
    ["answer_lookup", { question_en: FAQ[0].question_en, topic: FAQ[0].topic, booking_code: "NOD-0001" }],
    ["check_status", { booking_code: "NOD-0001" }],
  ])("%s asks once, and no later answer asks again", async (fn, body) => {
    const d = deskCtx();
    const id = await decided(d);
    const first = await run(d, fn, body);
    expect(first.answered_request).toBe(id);
    expect(String(first.reply).endsWith(`\n${line(d)}`)).toBe(true);
    expect(asks(await run(d, "check_status", { escalation_id: id }), line(d))).toBe(0);
    expect(asks(await run(d, "request_action", LATE), line(d))).toBe(0);
  });

  test("guest_context asks once in judge mode", async () => {
    const d = deskCtx();
    await run(d, "judge_mode", { lang: "en", phone: GUEST });
    await decided(d, { booking_code: undefined, until_time: "15:00" });
    expect(asks(await run(d, "guest_context", { phone: GUEST }), line(d))).toBe(1);
    expect((await run(d, "guest_context", { phone: GUEST })).reply).toBeUndefined();
  });

  test.each(["en", "hi", "ta", "ms"])("in the guest's language: %s", async (lang) => {
    const d = deskCtx();
    await decided(d, { guest_lang: lang });
    expect(asks(await run(d, "check_status", { booking_code: "NOD-0001" }), line(d, lang))).toBe(1);
  });

  test("not while the manager decides, not when a person took over", async () => {
    const d = deskCtx();
    await run(d, "request_action", LATE);
    expect(asks(await run(d, "check_status", { booking_code: "NOD-0001" }), line(d))).toBe(0);
    const t = deskCtx();
    await decided(t, {}, { outcome: "taken_over" });
    expect(asks(await run(t, "check_status", { booking_code: "NOD-0001" }), line(t))).toBe(0);
  });

  test.each(["safety", "human_request"])("never after %s", async (type) => {
    const d = deskCtx();
    const r = await run(d, "request_action", { ...LATE, type, reason: "please", room: "204", guest_text: "smoke in the corridor", issue: "smoke", location: "corridor" });
    const id = String(r.escalation_id);
    const esc = d.ctx.store.get(id)!;
    const reason = optionsFor(d.ctx, esc).reasons[0];
    decideAs(d.ctx, id, reason ? { outcome: "declined", reason } : { outcome: "approved" }, PRIMARY.id);
    expect(asks(await run(d, "check_status", { escalation_id: id }), line(d))).toBe(0);
  });

  test("a reply that asks for a missing detail does not ask for a rating too", async () => {
    const d = deskCtx();
    const id = await decided(d);
    const r = await run(d, "request_action", { booking_code: "NOD-0001", type: "refund", phone: GUEST });
    expect(r).toMatchObject({ result: "needs_info", answered_request: id });
    expect(asks(r, line(d))).toBe(0);
  });

  test("the template does not follow", async () => {
    const d = deskCtx();
    const id = await decided(d);
    await run(d, "check_status", { booking_code: "NOD-0001" });
    d.clock.t += d.ctx.nod.csat.delay_min * 60_000 * 2;
    await tickCsat(d.ctx);
    expect(templates(d)).toHaveLength(0);
    expect(d.ctx.csat.get(id)).toMatchObject({ send_status: "sent", send_detail: "in_chat" });
    expect(d.ctx.csat.summary().asked).toBe(1);
  });

  test.each([true, false])("a template Kipps accepted first: the chat asks as csat.in_chat.after_template says (%s)", async (after_template) => {
    const d = deskCtx();
    d.ctx.nod = { ...d.ctx.nod, csat: { ...d.ctx.nod.csat, in_chat: { ...d.ctx.nod.csat.in_chat, after_template } } };
    await decided(d);
    d.clock.t += d.ctx.nod.csat.delay_min * 60_000;
    await tickCsat(d.ctx);
    expect(templates(d)).toHaveLength(1);
    expect(asks(await run(d, "check_status", { booking_code: "NOD-0001" }), line(d))).toBe(after_template ? 1 : 0);
  });
});

describe("record_csat without a request id", () => {
  test("a bare number answers the sender's open question, once", async () => {
    const d = deskCtx();
    const id = await decided(d);
    await run(d, "check_status", { booking_code: "NOD-0001" });
    expect(await run(d, "record_csat", { score: "5", phone: GUEST })).toMatchObject({ recorded: true, score: 5, reopened: false });
    expect(d.ctx.csat.get(id)!.score).toBe(5);
    expect(await run(d, "record_csat", { score: 2, phone: GUEST })).toMatchObject({ recorded: false, reason: "no_open_question" });
    expect(d.ctx.csat.get(id)!.score).toBe(5);
  });

  test("no question, another sender, or one asked too long ago: not a rating", async () => {
    const d = deskCtx();
    expect(await run(d, "record_csat", { score: 5, phone: GUEST })).toMatchObject({ recorded: false });
    const id = await decided(d);
    await run(d, "check_status", { booking_code: "NOD-0001" });
    expect(await run(d, "record_csat", { score: 5, phone: phone("7788") })).toMatchObject({ recorded: false });
    d.clock.t += d.ctx.nod.csat.in_chat.open_hours * 3_600_000 + 1;
    expect(await run(d, "record_csat", { score: 5, phone: GUEST })).toMatchObject({ recorded: false });
    expect(d.ctx.csat.get(id)!.score).toBeNull();
  });

  test("a rating at or below the limit reopens the request", async () => {
    const d = deskCtx();
    const id = await decided(d);
    await run(d, "check_status", { booking_code: "NOD-0001" });
    const r = await run(d, "record_csat", { score: d.ctx.nod.reopen.csat_at_or_below, phone: GUEST });
    expect(r).toMatchObject({ recorded: true, reopened: true });
    expect(d.ctx.store.get(String(r.escalation_id))!.fields.reopened_from).toBe(id);
  });
});
