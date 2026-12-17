import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { settings } from "@/src/config/load";
import { BudgetGuard } from "@/src/kipps/budget";
import { KippsClient, kippsEnv } from "@/src/kipps/client";
import { findContact, rows, upsertContact } from "@/src/kipps/contacts-api";
import type { Ctx } from "@/src/kipps/desk";

// J6: the Contacts SAVE step against the real Kipps org, through the same upsertContact the server uses.
// Run on purpose only:  set -a; . state/kipps.env; set +a; npm run kipps:contacts-live
// One FICTIONAL test number (never messaged) is saved twice: first a POST with the stay, then a PATCH with the request
// outcome and a second tag. The read-back goes to evidence/contacts/live-<YYYYMMDD>.json with the number masked.
// Nothing is deleted. The wallet is read before and after; no AI reply, message or call is made.

const live = Boolean(process.env.KIPPS_API_KEY);
const use = "measurements";
// A fictional number built in parts so no phone-shaped literal sits in git (D-N11).
const phone = ["+91", "99999", "0", "4242"].join("");
const mask = (p: string) => p.replace(/\d(?=\d{2})/g, "•");

function ctx(): Ctx {
  const log: unknown[] = [];
  const guard = new BudgetGuard(settings.budget, (r) => log.push(r));
  const nod = { ...settings.nod, kipps: { ...settings.nod.kipps, contacts: { ...settings.nod.kipps.contacts, enabled: true } } };
  return { nod, client: new KippsClient(settings.nod.kipps, kippsEnv(), guard), guard } as unknown as Ctx;
}

describe.skipIf(!live)("Kipps Contacts, live (J6)", () => {
  test("fields exist, one fictional contact is created then updated with its first tag kept", { timeout: 120_000 }, async () => {
    const c = ctx();
    const cfg = c.nod.kipps.contacts;
    const wallet = async () => {
      const w = await c.client.wallet(use);
      return w.ok ? { ok: true, balance: w.data.balance } : { ok: false, reason: w.reason, ...(w.status ? { status: w.status } : {}) };
    };
    const before = await wallet();
    const fieldsBefore = await c.client.request("GET", cfg.paths.fields, use);
    const first = await upsertContact(c, phone, { booking_code: "NOD-FIC-0001", room: "204", guest_lang: "hi" }, ["nod:test-guest"], use);
    const second = await upsertContact(
      c,
      phone,
      { last_request: "late_checkout", request_status: "approved" },
      ["nod:late_checkout:approved"],
      use,
    );
    const fieldsAfter = await c.client.request("GET", cfg.paths.fields, use);
    const found = await c.client.request("GET", `${cfg.paths.contacts}?${cfg.phone_query}=${encodeURIComponent(phone)}`, use);
    const after = await wallet();
    const contact = found.ok ? findContact(cfg, found.data, phone) : null;
    const tagNames = (Array.isArray(contact?.tags) ? contact.tags : []).map((t) => (typeof t === "string" ? t : (t as { name?: string })?.name));
    const names = (r: typeof fieldsBefore) => (r.ok ? rows(r.data).map((f) => ({ name: f.name, type: f.type })) : null);
    const evidence = {
      measured_at: new Date().toISOString(),
      what: "J6: Kipps Contacts as the SAVE step, written by src/kipps/contacts-api.ts upsertContact against the real org",
      fictional_contact: "a made-up test number, never messaged; shown masked",
      config: { paths: cfg.paths, phone_query: cfg.phone_query, body: cfg.body },
      custom_fields: { before: names(fieldsBefore), after: names(fieldsAfter) },
      writes: [
        { call: "upsert 1: booking_code, room, guest_lang + tag nod:test-guest", result: first },
        { call: "upsert 2: last_request, request_status + tag nod:late_checkout:approved", result: second },
      ],
      read_back: contact
        ? {
            phone_number: mask(String(contact[cfg.body.phone])),
            tags: tagNames,
            custom_fields: contact[cfg.body.fields],
            source: contact.source ?? null,
            created_at: contact.created_at ?? null,
            updated_at: contact.updated_at ?? null,
          }
        : { found: false, status: found.ok ? 200 : found.status ?? null },
      wallet: { before, after },
      credits_spent_note: "The wallet path answers 404 to the API key (as since S0), so the spend is not measured here; the dashboard reading is the check.",
    };
    const day = evidence.measured_at.slice(0, 10).replaceAll("-", "");
    mkdirSync("evidence/contacts", { recursive: true });
    writeFileSync(`evidence/contacts/live-${day}.json`, JSON.stringify(evidence, null, 2) + "\n");
    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: true, how: "updated" });
    expect(tagNames).toEqual(expect.arrayContaining(["nod:test-guest", "nod:late_checkout:approved"]));
    const kept = contact?.[cfg.body.fields] as Record<string, unknown> | undefined;
    expect(kept).toMatchObject({ booking_code: "NOD-FIC-0001", request_status: "approved" });
  });
});
