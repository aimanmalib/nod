import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { settings } from "@/src/config/load";
import { BudgetGuard } from "@/src/kipps/budget";
import { KippsClient, kippsEnv } from "@/src/kipps/client";
import { upsertContact } from "@/src/kipps/contacts-api";
import type { Ctx } from "@/src/kipps/desk";
import { guestContext } from "@/src/kipps/functions/context";

// JG9 (D38): the agent's read of the guest's Kipps contact, against the real org, through the same guestContext the server
// answers. Run on purpose only:  set -a; . state/kipps.env; set +a; npm run kipps:context-live
// The J6 FICTIONAL test number (never messaged) is saved with a made-up stay, then read back by number; a second fictional
// number that was never saved must read as new. Output: evidence/spikes/S9-contact-read.json, numbers masked, no values
// beyond the made-up ones. Nothing is deleted or messaged; reads and writes on Contacts spend no credits.

const live = Boolean(process.env.KIPPS_API_KEY);
const use = "measurements";
const known = ["+91", "99999", "0", "4242"].join("");
const unknown = ["+91", "99999", "0", "4243"].join("");
const mask = (p: string) => p.replace(/\d(?=\d{2})/g, "•");
const stay = { booking_code: "NOD-J9-FICT", room: "204", guest_lang: "hi", stage: "new" } as const;

function ctx(events: unknown[]): Ctx {
  const guard = new BudgetGuard(settings.budget, () => undefined);
  const nod = { ...settings.nod, kipps: { ...settings.nod.kipps, contacts: { ...settings.nod.kipps.contacts, enabled: true } } };
  return { nod, client: new KippsClient(settings.nod.kipps, kippsEnv(), guard), guard, log: { append: (e: unknown) => events.push(e) } } as unknown as Ctx;
}

describe.skipIf(!live)("guest_context, live (JG9)", () => {
  test("a saved fictional guest reads back as returning without the booking code; an unsaved number reads as new", { timeout: 120_000 }, async () => {
    const events: unknown[] = [];
    const c = ctx(events);
    const seed = await upsertContact(c, known, stay, [], use);
    const t0 = Date.now();
    const returning = (await guestContext(c, { phone: known })).body;
    const ms = Date.now() - t0;
    const fresh = (await guestContext(c, { phone: unknown })).body;
    const evidence = {
      measured_at: new Date().toISOString(),
      what: "JG9: can the WhatsApp agent read what Nod saved on the guest's Kipps contact? Four read paths, one measured here",
      fictional_contacts: { saved: mask(known), never_saved: mask(unknown), note: "made-up numbers in our own org, never messaged" },
      seed: { values: stay, result: seed },
      paths: {
        server_function_guest_context: {
          status: returning.result === "returning" && fresh.result === "new" ? "works" : "failed",
          how: "API function guest_context(phone) → GET /api/v1/contacts/contacts/?search=<number>; answers kipps.contacts.read.fields only",
          read_fields: settings.nod.kipps.contacts.read.fields,
          saved_guest: returning,
          unsaved_number: fresh,
          booking_code_returned: JSON.stringify(returning).includes(stay.booking_code),
          round_trip_ms: ms,
          events,
        },
        built_in_manage_contact_allowed_fields: {
          status: "not_measured",
          why: "a dashboard setting on the agent (Allowed Fields for AI: room, guest_lang, stage); measured only in a WhatsApp chat",
        },
        instructions_reading_contact_fields: {
          status: "not_measured",
          why: "the Kipps docs we read name no way to put a contact field into the agent's instructions; guest_context does it instead",
        },
        built_in_find_contact_by_field: {
          status: "not_turned_on",
          why: "it returns every field of the contact found by one value the guest gives; looked up by booking code it would skip the last-name check of lookup_booking",
        },
      },
    };
    mkdirSync("evidence/spikes", { recursive: true });
    writeFileSync("evidence/spikes/S9-contact-read.json", JSON.stringify(evidence, null, 2) + "\n");
    expect(seed.ok).toBe(true);
    expect(returning).toMatchObject({ result: "returning", room: "204", guest_lang: "hi", stage: "new" });
    expect(evidence.paths.server_function_guest_context.booking_code_returned).toBe(false);
    expect(fresh).toMatchObject({ result: "new" });
  });
});
