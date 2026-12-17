import type { Escalation } from "@/src/escalation/store";
import { minuteMs } from "@/src/escalation/sla";
import { sendDue, templateFor } from "@/src/followup/ask";
import type { Ctx } from "@/src/kipps/desk";
import type { Answer } from "./store";

// The event-based follow-up (JG8, D34): when a manager's decision carried out one of fix_check.on_offers (a room move, a repair
// tonight), the guest is asked fix_check.delay_min later «Is it working now?» through nod_fix_check_<lang> with Yes / No quick
// replies. Judge mode's fast clock shortens the minute like the ladder's. Sending is shared with CSAT (src/followup/ask.ts).

type Nod = Ctx["nod"];

export const fixCheckTemplate = (nod: Nod, lang: string | undefined) =>
  templateFor(nod.fix_check.template, nod.fix_check.template_langs, nod.kipps.template_lang_fallback, lang);

/** Call in the transaction that closes the request. True when a question was scheduled. */
export function scheduleFixCheck(ctx: Ctx, esc: Escalation): boolean {
  const fixed = esc.outcome === "approved" || esc.outcome === "changed";
  if (esc.state !== "closed" || !fixed || !esc.choice || !ctx.nod.fix_check.on_offers.includes(esc.choice)) return false;
  const due = new Date(ctx.now().getTime() + ctx.nod.fix_check.delay_min * minuteMs(esc.fast_clock, ctx.nod)).toISOString();
  return ctx.fixChecks.schedule({ escalation_id: esc.id, booking_code: esc.booking_code, guest_lang: esc.guest_lang, due_at: due });
}

export const tickFixChecks = (ctx: Ctx): Promise<string[]> => sendDue(ctx, ctx.fixChecks, (lang) => fixCheckTemplate(ctx.nod, lang));

/**
 * The guest's answer as the agent passed it: "yes" / "no", or a quick-reply label from any language file (index 0 = Yes,
 * 1 = No), in any case. Anything else is null.
 */
export function parseAnswer(ctx: Ctx, v: unknown): Answer | null {
  const s = typeof v === "string" ? v.trim().toLowerCase() : typeof v === "boolean" ? (v ? "yes" : "no") : "";
  if (!s) return null;
  const labels = Object.values(ctx.langs).map((l) => l.template.fix_check_buttons.map((b) => b.toLowerCase()));
  if (s === "yes" || labels.some((b) => b[0] === s)) return "yes";
  if (s === "no" || labels.some((b) => b[1] === s)) return "no";
  return null;
}
