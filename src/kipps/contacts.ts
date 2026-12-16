import { STAYS_OPEN } from "@/src/escalation/machine";
import type { Escalation } from "@/src/escalation/store";
import { creditUse } from "./cards";
import type { Ctx } from "./desk";

// Kipps Contacts (D-N15, PRD §5.5 step 8): when an escalation is final, the guest's contact in Kipps carries the result.
//   1. The tag. The agent tags the contact with the built-in Tag Contact function; the server only names the tag, in
//      check_status `contact_tag` (kipps/agent.md tells the agent to tag with it). No API call from here.
//   2. Attributes (language, booking code, last outcome). Sent from the server only when config/nod.json
//      kipps.contacts.update_path names an endpoint. Spike S5 found no Contacts API answering this key, so the path is null
//      and every final request logs `kipps.contact_skipped` with `no_contacts_api` (docs/LIMITS.md).
// The guest's number lives in memory only (D-N11); events never carry it.

export type ContactsConfig = Ctx["nod"]["kipps"]["contacts"];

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

/** The contact's custom fields, under the names config gives them in Kipps. Empty values are left out. */
export function contactAttributes(cfg: ContactsConfig, esc: Escalation): Record<string, string> {
  const values = { lang: esc.guest_lang, booking: esc.booking_code, outcome: outcomeLabel(esc) };
  const out: Record<string, string> = {};
  for (const [key, field] of Object.entries(cfg.attributes)) {
    const v = values[key as keyof typeof values];
    if (v) out[field] = v;
  }
  return out;
}

/** What /board shows for a request: the tag to look for and the Kipps contacts page to look in. */
export function contactLink(cfg: ContactsConfig, esc: Escalation): { tag: string; url: string } | null {
  const tag = contactTag(cfg, esc);
  return tag ? { tag, url: cfg.dashboard_url } : null;
}

/** After a request is final: update the guest's contact attributes in Kipps when an endpoint is configured. Never throws. */
export async function syncContact(ctx: Ctx, esc: Escalation): Promise<void> {
  const cfg = ctx.nod.kipps.contacts;
  const tag = contactTag(cfg, esc);
  if (!tag) return;
  const base = { booking_code: esc.booking_code, ref: esc.id };
  const skip = (reason: string) => {
    ctx.log.append({ kind: "kipps.contact_skipped", ...base, data: { tag, reason } });
  };
  if (!cfg.update_path) return skip("no_contacts_api");
  const phone = ctx.phones.get(esc.id);
  if (!phone) return skip("no_contact");
  const attributes = contactAttributes(cfg, esc);
  const r = await ctx.client.updateContact(cfg.update_path, { phone, tag, attributes }, creditUse());
  ctx.log.append({
    kind: r.ok ? "kipps.contact_updated" : "kipps.contact_failed",
    ...base,
    data: { tag, fields: Object.keys(attributes).join(","), ...(r.ok ? { attempts: r.attempts } : { reason: r.reason }) },
  });
}
