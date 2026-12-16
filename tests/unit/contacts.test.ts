import { describe, expect, test } from "vitest";
import { nodSchema } from "@/src/config/schema";
import { decideByLink, optionsFor } from "@/src/escalation/decide";
import { signLink } from "@/src/escalation/links";
import type { Escalation } from "@/src/escalation/store";
import { contactAttributes, contactLink, contactTag, isFinal, syncContact, type ContactsConfig } from "@/src/kipps/contacts";
import { runFunction } from "@/src/kipps/functions";
import { deskCtx, ENV, GUEST, PRIMARY, settle, type fakeKipps } from "./kipps-fixture";

// Kipps Contacts (D-N15, D14): the tag check_status hands the agent once a request is final, and the attribute update the
// server sends when an endpoint is configured, against a fake Kipps. The contacts config is frozen here, so an owner's edit
// of the tag pattern or field names in config/nod.json does not turn these red.

const FROZEN: ContactsConfig = {
  tag: "nod:{type}:{outcome}",
  update_path: null,
  attributes: { lang: "guest_lang", booking: "booking_code", outcome: "last_outcome" },
  dashboard_url: "https://contacts.invalid/",
};
const PATH = "/contacts/update/";

type Desk = ReturnType<typeof deskCtx>;

function desk(contacts: Partial<ContactsConfig> = {}, reply?: Parameters<typeof fakeKipps>[0]): Desk {
  const d = deskCtx({ reply });
  d.ctx.nod = { ...d.ctx.nod, kipps: { ...d.ctx.nod.kipps, contacts: { ...FROZEN, ...contacts } } };
  return d;
}

async function open(d: Desk, body: Record<string, unknown>) {
  const r = await runFunction(d.ctx, "request_action", { booking_code: "NOD-0001", ask_en: "please decide", tried: "none", phone: GUEST, ...body });
  expect(r.body.result).toBe("sent_to_manager");
  await r.later?.();
  return d.ctx.store.get(String(r.body.escalation_id))!;
}

const link = (d: Desk, id: string) =>
  signLink({ escalation_id: id, manager_id: PRIMARY.id }, { secret: ENV.NOD_LINK_SECRET!, ttlMin: 120, now: d.ctx.now() }).token;

const lateCheckout = { type: "late_checkout", until_time: "14:00", guest_lang: "en" };
const contactCalls = (d: Desk) => d.calls.filter((c) => c.url.endsWith(PATH));
const events = (d: Desk, kind: string) => d.ctx.log.list().filter((e) => e.kind === kind);

const esc = (p: Partial<Escalation>): Escalation =>
  ({ id: "esc_t", type: "refund", state: "sent", outcome: null, choice: null, booking_code: "NOD-0001", guest_lang: "hi", ...p }) as Escalation;

describe("contact tag", () => {
  test("none while waiting; nod:<type>:<outcome> once a manager decides, and check_status hands it to the agent", async () => {
    const d = desk();
    const e = await open(d, lateCheckout);
    expect((await runFunction(d.ctx, "check_status", { escalation_id: e.id })).body.contact_tag).toBeNull();
    const r = decideByLink(d.ctx, link(d, e.id), { outcome: "declined", reason: optionsFor(d.ctx, e).reasons[0] });
    expect(r.ok).toBe(true);
    const s = await runFunction(d.ctx, "check_status", { escalation_id: e.id });
    expect(s.body).toMatchObject({ state: "closed", outcome: "declined", contact_tag: "nod:late_checkout:declined" });
  });

  test("a taught answer is tagged answered; take over is tagged taken_over", async () => {
    const d = desk();
    const q = await open(d, { type: "unknown_question", question_en: "Can I bring my dog?", topic: "pets" });
    expect(decideByLink(d.ctx, link(d, q.id), { outcome: "answered", answer_en: "Small dogs only.", save: false }).ok).toBe(true);
    expect(contactTag(FROZEN, d.ctx.store.get(q.id)!)).toBe("nod:unknown_question:answered");
    const t = await open(d, { type: "refund", amount: "2500", currency: "INR", reason: "tour cancelled", booking_code: "NOD-0002" });
    expect(decideByLink(d.ctx, link(d, t.id), { outcome: "taken_over" }).ok).toBe(true);
    expect(contactTag(FROZEN, d.ctx.store.get(t.id)!)).toBe("nod:refund:taken_over");
  });

  test("an expiry is final unless the request stays open for a manager", () => {
    expect(isFinal(esc({ state: "expired", outcome: "decline" }))).toBe(true);
    expect(contactTag(FROZEN, esc({ state: "expired", outcome: "decline" }))).toBe("nod:refund:expired");
    expect(isFinal(esc({ state: "expired", outcome: "stay_open_with_person" }))).toBe(false);
    expect(contactTag(FROZEN, esc({ state: "expired", outcome: "stay_open_with_person" }))).toBeNull();
    for (const state of ["draft", "sent", "reminded", "backup", "voice", "decided", "executed"] as const) expect(contactTag(FROZEN, esc({ state }))).toBeNull();
  });

  test("the pattern is config, and words outside a-z 0-9 _ - become _", () => {
    expect(contactTag({ ...FROZEN, tag: "guest-{outcome}-{type}" }, esc({ state: "closed", outcome: "approved", type: "Room Move" }))).toBe("guest-approved-room_move");
    const bad = nodSchema.shape.kipps.shape.contacts.safeParse({ ...FROZEN, tag: "nod:{type}" });
    expect(bad.success).toBe(false);
  });

  test("attributes under the configured names; empty values left out; the board link carries the tag", () => {
    const closed = esc({ state: "closed", outcome: "approved" });
    expect(contactAttributes(FROZEN, closed)).toEqual({ guest_lang: "hi", booking_code: "NOD-0001", last_outcome: "approved" });
    expect(contactAttributes({ ...FROZEN, attributes: { lang: "Language" } }, esc({ state: "closed", outcome: "approved", booking_code: null }))).toEqual({ Language: "hi" });
    expect(contactLink(FROZEN, closed)).toEqual({ tag: "nod:refund:approved", url: FROZEN.dashboard_url });
    expect(contactLink(FROZEN, esc({}))).toBeNull();
  });
});

describe("contact attributes from the server", () => {
  test("no endpoint configured (spike S5): no call, kipps.contact_skipped no_contacts_api", async () => {
    const d = desk();
    const e = await open(d, lateCheckout);
    const r = decideByLink(d.ctx, link(d, e.id), { outcome: "approved" });
    if (!r.ok) throw new Error(r.error);
    await r.later();
    await settle();
    expect(contactCalls(d)).toHaveLength(0);
    expect(events(d, "kipps.contact_skipped").map((x) => x.data)).toEqual([{ tag: "nod:late_checkout:approved", reason: "no_contacts_api" }]);
  });

  test("with an endpoint: one POST after the guest's update, with phone, tag and fields; the event has no number", async () => {
    const d = desk({ update_path: PATH });
    const e = await open(d, lateCheckout);
    const r = decideByLink(d.ctx, link(d, e.id), { outcome: "approved" });
    if (!r.ok) throw new Error(r.error);
    await r.later();
    await settle();
    const calls = contactCalls(d);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      method: "POST",
      body: { phone: GUEST, tag: "nod:late_checkout:approved", attributes: { guest_lang: "en", booking_code: "NOD-0001", last_outcome: "approved" } },
    });
    const kinds = d.calls.map((c) => (c.url.endsWith(PATH) ? "contact" : "other"));
    expect(kinds.at(-1)).toBe("contact");
    const ev = events(d, "kipps.contact_updated");
    expect(ev).toHaveLength(1);
    expect(JSON.stringify(ev[0])).not.toContain(GUEST.slice(-6));
  });

  test("Kipps refuses: kipps.contact_failed, nothing thrown; no number known: skipped no_contact", async () => {
    const d = desk({ update_path: PATH }, (c) => (c.url.endsWith(PATH) ? new Response("no", { status: 404 }) : Response.json({ ok: true })));
    const e = await open(d, lateCheckout);
    const r = decideByLink(d.ctx, link(d, e.id), { outcome: "approved" });
    if (!r.ok) throw new Error(r.error);
    await r.later();
    expect(events(d, "kipps.contact_failed").map((x) => x.data)).toEqual([expect.objectContaining({ reason: "rejected" })]);
    d.ctx.phones.delete(e.id);
    await syncContact(d.ctx, d.ctx.store.get(e.id)!);
    expect(events(d, "kipps.contact_skipped").at(-1)?.data).toMatchObject({ reason: "no_contact" });
  });

  test("an open request is never synced", async () => {
    const d = desk({ update_path: PATH });
    const e = await open(d, lateCheckout);
    await syncContact(d.ctx, e);
    expect(contactCalls(d)).toHaveLength(0);
    expect(events(d, "kipps.contact_skipped")).toHaveLength(0);
  });
});
