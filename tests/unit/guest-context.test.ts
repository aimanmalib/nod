import { describe, expect, test } from "vitest";
import { runFunction } from "@/src/kipps/functions";
import { kipps } from "./contacts-fake";
import { phone } from "./kipps-fixture";

// guest_context (JG9, D38): the agent reads the guest's saved contact by the sender's number. Only kipps.contacts.read.fields
// come back; the booking code never does, and the number is in no event.

const num = phone("4321");
const saved = { booking_code: "NOD-FICT", room: "204", guest_lang: "hi", stage: "waiting_manager", csat: 5, request_status: "sent" };

describe("guest_context", () => {
  test("a returning guest gets room, language and stage, and nothing else that was saved", async () => {
    const k = kipps();
    k.contacts.push({ id: 7, phone_number: num, tags: [], custom_fields: saved });
    const r = await runFunction(k.ctx, "guest_context", { phone: num });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, result: "returning", room: "204", guest_lang: "hi", stage: "waiting_manager" });
    expect(JSON.stringify(r.body)).not.toContain("NOD-FICT");
    expect(k.api()).toEqual([`GET /c/contacts/`]);
    const ev = k.events("kipps.contact_read");
    expect(ev.map((e) => e.data)).toEqual([{ result: "returning", fields: "room,guest_lang,stage" }]);
    expect(JSON.stringify(k.ctx.log.list())).not.toContain("4321");
  });

  test("the fields answered follow config: a narrower list answers less", async () => {
    const k = kipps();
    k.ctx.nod.kipps.contacts = { ...k.ctx.nod.kipps.contacts, read: { fields: ["guest_lang"] } };
    k.contacts.push({ id: 7, phone_number: num, tags: [], custom_fields: saved });
    expect((await runFunction(k.ctx, "guest_context", { phone: num })).body).toEqual({ ok: true, result: "returning", guest_lang: "hi" });
  });

  test("an unknown number, or a contact with none of the fields, is new", async () => {
    const k = kipps();
    expect((await runFunction(k.ctx, "guest_context", { phone: num })).body).toEqual({ ok: true, result: "new" });
    k.contacts.push({ id: 7, phone_number: num, tags: [], custom_fields: { booking_code: "NOD-FICT", room: "  " } });
    expect((await runFunction(k.ctx, "guest_context", { phone: num })).body).toEqual({ ok: true, result: "new" });
  });

  test("no number, contacts off or Kipps refusing: no guess, the agent carries on as with any guest", async () => {
    const k = kipps({ fail: () => 500 });
    expect((await runFunction(k.ctx, "guest_context", {})).body).toEqual({ ok: true, result: "no_phone" });
    expect((await runFunction(k.ctx, "guest_context", { phone: num })).body).toEqual({ ok: true, result: "unknown", reason: "unavailable" });
    k.ctx.nod.kipps.contacts = { ...k.ctx.nod.kipps.contacts, enabled: false };
    const before = k.calls.length;
    expect((await runFunction(k.ctx, "guest_context", { phone: num })).body).toEqual({ ok: true, result: "unknown", reason: "contacts_off" });
    expect(k.calls.length).toBe(before);
  });
});

describe("the read list in config", () => {
  test("the booking code and the rating can never be read back", async () => {
    const { contactsSchema } = await import("@/src/config/contacts-schema");
    const { settings } = await import("@/src/config/load");
    const c = settings.nod.kipps.contacts;
    expect(c.read.fields).not.toContain("booking_code");
    for (const bad of ["booking_code", "csat"]) expect(contactsSchema.safeParse({ ...c, read: { fields: [bad] } }).success).toBe(false);
  });
});
