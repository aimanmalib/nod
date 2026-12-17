import { describe, expect, test } from "vitest";
import { decideByLink } from "@/src/escalation/decide";
import { signLink } from "@/src/escalation/links";
import { ensureCustomFields, findContact, rows, upsertContact } from "@/src/kipps/contacts-api";
import { saveContact } from "@/src/kipps/contacts";
import { runFunction } from "@/src/kipps/functions";
import { CONTACTS, deskCtx, ENV, GUEST, phone, PRIMARY, settle, type Call } from "./kipps-fixture";

// The Contacts API (D-N17) against a fake Kipps that keeps contacts and custom fields like the real list answers
// (`{ count, next, previous, results }`, measured 16 Dec). Paths and keys come from the frozen CONTACTS config.

type Contact = { id: number; phone_number: string; tags: unknown[]; custom_fields: Record<string, unknown> };

function kipps(o: { fail?: (c: Call) => number | null } = {}) {
  const fields: { id: number; name: string; field_type: string }[] = [];
  const contacts: Contact[] = [];
  const page = <T,>(results: T[]) => Response.json({ count: results.length, next: null, previous: null, results });
  const reply = (c: Call) => {
    const code = o.fail?.(c);
    if (code) return new Response("{}", { status: code });
    const u = new URL(c.url);
    const path = u.pathname.replace(/^\/api/, "");
    if (path === CONTACTS.paths.fields) {
      if (c.method === "GET") return page(fields);
      fields.push({ id: fields.length + 1, ...c.body });
      return Response.json(fields.at(-1), { status: 201 });
    }
    if (path === CONTACTS.paths.contacts) {
      if (c.method === "GET") return page(contacts.filter((x) => x.phone_number === u.searchParams.get("phone_number")));
      contacts.push({ id: contacts.length + 7, tags: [], custom_fields: {}, ...c.body });
      return Response.json(contacts.at(-1), { status: 201 });
    }
    const m = path.match(/^\/c\/contacts\/(\d+)\/$/);
    const one = m && contacts.find((x) => x.id === Number(m[1]));
    if (one && c.method === "PATCH") {
      Object.assign(one, c.body);
      return Response.json(one);
    }
    return Response.json({ ok: true });
  };
  const d = deskCtx({ reply });
  d.ctx.nod = { ...d.ctx.nod, kipps: { ...d.ctx.nod.kipps, contacts: { ...CONTACTS, enabled: true } } };
  const api = () => d.calls.filter((c) => c.url.includes("/c/")).map((c) => `${c.method} ${new URL(c.url).pathname.replace(/^\/api/, "")}`);
  const events = (kind: string) => d.ctx.log.list().filter((e) => e.kind === kind);
  return { ...d, fields, contacts, api, events };
}

describe("custom fields", () => {
  test("the six configured fields are created once, with name and type; a field Kipps already has is not created again", async () => {
    const k = kipps();
    k.fields.push({ id: 99, name: "Room", field_type: "text" });
    expect(await ensureCustomFields(k.ctx, "t")).toEqual({ ok: true, created: 5 });
    expect(k.fields.map((f) => [f.name, f.field_type])).toEqual([
      ["Room", "text"],
      ["booking_code", "text"],
      ["guest_lang", "text"],
      ["last_request", "text"],
      ["request_status", "text"],
      ["csat", "number"],
    ]);
    expect(await ensureCustomFields(k.ctx, "t")).toEqual({ ok: true, created: 0 });
    expect(k.api().filter((x) => x.startsWith("GET /c/fields/"))).toHaveLength(1);
  });

  test("a refused field list is retried on the next save, not remembered as done", async () => {
    let refuse = true;
    const k = kipps({ fail: (c) => (refuse && c.url.includes("/c/fields/") ? 500 : null) });
    expect(await ensureCustomFields(k.ctx, "t")).toMatchObject({ ok: false, step: "fields", reason: "unavailable" });
    refuse = false;
    expect(await ensureCustomFields(k.ctx, "t")).toEqual({ ok: true, created: 6 });
  });
});

describe("upsert by phone number", () => {
  test("first save POSTs the contact; the second PATCHes it, keeping the tags it had and the fields not sent", async () => {
    const k = kipps();
    expect(await upsertContact(k.ctx, GUEST, { booking_code: "NOD-0001", room: "204" }, [], "t")).toMatchObject({ ok: true, how: "created" });
    k.contacts[0].tags = ["vip", { name: "returning" }];
    k.contacts[0].custom_fields.csat = 5;
    const r = await upsertContact(k.ctx, GUEST, { request_status: "approved" }, ["nod:refund:approved"], "t");
    expect(r).toMatchObject({ ok: true, how: "updated", new_fields: 0 });
    expect(k.contacts).toHaveLength(1);
    expect(k.contacts[0].tags).toEqual(["vip", "returning", "nod:refund:approved"]);
    expect(k.contacts[0].custom_fields).toEqual({ booking_code: "NOD-0001", room: "204", csat: 5, request_status: "approved" });
    expect(k.api()).toEqual([
      "GET /c/fields/", ...Array(6).fill("POST /c/fields/"),
      "GET /c/contacts/", "POST /c/contacts/",
      "GET /c/contacts/", "PATCH /c/contacts/7/",
    ]);
  });

  test("a tag the contact already has is not sent again; no new tag = no tags key in the PATCH", async () => {
    const k = kipps();
    await upsertContact(k.ctx, GUEST, {}, ["nod:refund:approved"], "t");
    await upsertContact(k.ctx, GUEST, { csat: 4 }, ["nod:refund:approved"], "t");
    const patch = k.calls.find((c) => c.method === "PATCH")!;
    expect(patch.body).not.toHaveProperty("tags");
    expect(k.contacts[0].tags).toEqual(["nod:refund:approved"]);
  });

  test("a match is by digits, so a list that ignores the filter still finds the right contact", () => {
    const other = phone("77");
    const data = { results: [{ id: 1, phone_number: other }, { id: 2, phone_number: GUEST.replace("+", "") }] };
    expect(findContact(CONTACTS, data, GUEST)?.id).toBe(2);
    expect(findContact(CONTACTS, { results: [] }, GUEST)).toBeNull();
    expect(rows([{ a: 1 }, null, 3])).toEqual([{ a: 1 }]);
    expect(rows({ nothing: true })).toEqual([]);
  });

  test("two saves for one number at once make one contact, not two", async () => {
    const k = kipps();
    await Promise.all([upsertContact(k.ctx, GUEST, { room: "204" }, [], "t"), upsertContact(k.ctx, GUEST, { guest_lang: "hi" }, [], "t")]);
    expect(k.contacts).toHaveLength(1);
    expect(k.contacts[0].custom_fields).toEqual({ room: "204", guest_lang: "hi" });
  });
});

describe("failures never throw and never log the number", () => {
  for (const [label, code, reason] of [["4xx", 400, "rejected"], ["5xx", 503, "unavailable"]] as const) {
    test(`${label} on the contact write: kipps.contact_failed with the step`, async () => {
      const k = kipps({ fail: (c) => (c.method === "POST" && c.url.endsWith("/c/contacts/") ? code : null) });
      await expect(saveContact(k.ctx, GUEST, { room: "204" }, [], { booking_code: "NOD-0001" })).resolves.toBeUndefined();
      const ev = k.events("kipps.contact_failed");
      expect(ev.map((e) => e.data)).toEqual([expect.objectContaining({ step: "create", reason, status: code, fields: "room" })]);
      expect(JSON.stringify(k.ctx.log.list())).not.toContain(GUEST.slice(-6));
    });
  }
});

describe("where Nod saves", () => {
  test("lookup_booking with phone: booking code, room and language on the contact after the answer", async () => {
    const k = kipps();
    const r = await runFunction(k.ctx, "lookup_booking", { booking_code: "NOD-0001", last_name: "Alpha", guest_lang: "hi", phone: GUEST });
    expect(r.body.found).toBe(true);
    expect(k.contacts).toHaveLength(0);
    await r.later?.();
    expect(k.contacts[0].custom_fields).toEqual({ booking_code: "NOD-0001", room: "101", guest_lang: "hi" });
    expect(k.events("kipps.contact_saved").map((e) => e.data)).toEqual([expect.objectContaining({ how: "created", fields: "booking_code,room,guest_lang", new_fields: 6 })]);
  });

  test("a request: open → sent on the contact; decided → outcome and tag, one contact throughout", async () => {
    const k = kipps();
    const r = await runFunction(k.ctx, "request_action", { type: "late_checkout", until_time: "14:00", guest_lang: "en", booking_code: "NOD-0001", ask_en: "late checkout", tried: "none", phone: GUEST });
    await r.later?.();
    expect(k.contacts[0].custom_fields).toMatchObject({ last_request: "late_checkout", request_status: "sent" });
    const id = String(r.body.escalation_id);
    const token = signLink({ escalation_id: id, manager_id: PRIMARY.id }, { secret: ENV.NOD_LINK_SECRET!, ttlMin: 120, now: k.ctx.now() }).token;
    const dec = decideByLink(k.ctx, token, { outcome: "approved" });
    if (!dec.ok) throw new Error(dec.error);
    await dec.later();
    await settle();
    expect(k.contacts).toHaveLength(1);
    expect(k.contacts[0].custom_fields).toMatchObject({ request_status: "approved" });
    expect(k.contacts[0].tags).toEqual(["nod:late_checkout:approved"]);
  });

  test("a ladder step (reminder) writes the new state", async () => {
    const k = kipps();
    const r = await runFunction(k.ctx, "request_action", { type: "late_checkout", until_time: "14:00", guest_lang: "en", booking_code: "NOD-0001", ask_en: "late checkout", tried: "none", phone: GUEST });
    await r.later?.();
    k.clock.t += 60 * 60 * 1000;
    k.ctx.sla.tick();
    await settle();
    await settle();
    expect(k.contacts).toHaveLength(1);
    expect(k.contacts[0].custom_fields.request_status).not.toBe("sent");
  });
});
