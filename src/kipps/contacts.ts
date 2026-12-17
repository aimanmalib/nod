import { STAYS_OPEN } from "@/src/escalation/machine";
import type { Escalation } from "@/src/escalation/store";
import { creditUse } from "./cards";
import { upsertContact, type ContactsConfig, type Values } from "./contacts-api";
import { assigneeFor, stageOf, wantsAssignee } from "./contacts-stage";
import type { Ctx } from "./desk";

// Kipps Contacts as Nod's SAVE step (D-N15, D-N17, PRD §5.5 step 8). The guest's contact in Kipps carries their stay and
// their request, written by the server through the Contacts API (./contacts-api.ts):
//   lookup_booking found   → booking_code, room, guest_lang, stage new
//   every request status   → booking_code, guest_lang, last_request (the type), request_status (state, or the outcome once
//                            final), stage (./contacts-stage.ts, D32) and, while a manager is asked, the assignee; a final
//                            request also adds the tag nod:<type>:<outcome> (pattern in config)
//   CSAT (later)           → csat
// The agent can tag too, with the built-in Tag Contact function: check_status hands it the same `contact_tag`.
// With kipps.contacts.enabled false nothing is called and `kipps.contact_skipped contacts_off` is logged.
// The guest's number lives in memory only (D-N11); events carry the request ref, the field names and the tag, never the number.

export type { ContactsConfig };

/** Closed, or expired with nothing left for a manager to decide. */
export function isFinal(esc: Escalation): boolean {
  if (esc.state === "closed") return true;
  return esc.state === "expired" && !STAYS_OPEN.test(esc.outcome ?? "");
}

/** The outcome word for the tag: what the manager chose, `answered` for a taught answer, `expired` when nobody answered. */
export function outcomeLabel(esc: Escalation): string | null {
  if (!isFinal(esc)) return null;
  if (esc.state === "expired") return "expired";
  if (esc.choice === "answered") return "answered";
  return esc.outcome;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9_-]+/g, "_");

/** `nod:<type>:<outcome>` (the pattern is config), or null while the request is still open. */
export function contactTag(cfg: ContactsConfig, esc: Escalation): string | null {
  const outcome = outcomeLabel(esc);
  if (!outcome) return null;
  return cfg.tag.replace("{type}", slug(esc.type)).replace("{outcome}", slug(outcome));
}

/** What the guest's contact says about a request: the state while it is open, the outcome once it is final, and its stage. */
export function requestValues(cfg: ContactsConfig, esc: Escalation): Values {
  return {
    booking_code: esc.booking_code ?? undefined,
    guest_lang: esc.guest_lang,
    last_request: esc.type,
    request_status: outcomeLabel(esc) ?? esc.state,
    stage: stageOf(cfg, esc),
  };
}

/** What /board shows for a request: the tag to look for and the Kipps contacts page to look in. */
export function contactLink(cfg: ContactsConfig, esc: Escalation): { tag: string; url: string } | null {
  const tag = contactTag(cfg, esc);
  return tag ? { tag, url: cfg.dashboard_url } : null;
}

/** Is there anything to save for this number? Callers use it to skip scheduling work after the answer. */
export const contactsOn = (ctx: Ctx, phone: string | undefined) => Boolean(ctx.nod.kipps.contacts.enabled && phone);

type Base = { booking_code?: string | null; ref?: string };

/** Save values (and tags) on the contact for this number. Never throws; one event says what happened. */
export async function saveContact(ctx: Ctx, phone: string | undefined, values: Values, tags: string[], base: Base): Promise<void> {
  const fields = Object.keys(values).filter((k) => values[k as keyof Values] !== undefined).join(",");
  const tag: Record<string, string> = tags.length ? { tag: tags.join(",") } : {};
  const skip = (reason: string) => void ctx.log.append({ kind: "kipps.contact_skipped", ...base, data: { ...tag, reason } });
  const cfg = ctx.nod.kipps.contacts;
  if (!cfg.enabled) return skip("contacts_off");
  if (!phone) return skip("no_contact");
  try {
    const use = creditUse();
    // The assignee while a manager is asked; the save goes ahead without one and the event says why (D32).
    const who = typeof values.stage === "string" && wantsAssignee(cfg, values.stage) ? await assigneeFor(ctx, use) : null;
    const top = who?.ok ? { [cfg.body.assignee]: who.id } : {};
    const assignee: Record<string, string> = who ? { assignee: who.ok ? "set" : who.reason } : {};
    const r = await upsertContact(ctx, phone, values, tags, use, top);
    ctx.log.append(
      r.ok
        ? { kind: "kipps.contact_saved", ...base, data: { ...tag, fields, how: r.how, new_fields: r.new_fields, ...assignee } }
        : { kind: "kipps.contact_failed", ...base, data: { ...tag, fields, step: r.step, reason: r.reason, ...(r.status ? { status: r.status } : {}), ...assignee } },
    );
  } catch (e) {
    ctx.log.append({ kind: "kipps.contact_failed", ...base, data: { ...tag, fields, step: "unexpected", reason: e instanceof Error ? e.message : String(e) } });
  }
}

/** After any status change of a request: its state (or outcome) on the guest's contact, and the tag once it is final. */
export function syncContact(ctx: Ctx, esc: Escalation): Promise<void> {
  const now = ctx.store.get(esc.id) ?? esc;
  const tag = contactTag(ctx.nod.kipps.contacts, now);
  return saveContact(ctx, ctx.phones.get(now.id), requestValues(ctx.nod.kipps.contacts, now), tag ? [tag] : [], { booking_code: now.booking_code, ref: now.id });
}
