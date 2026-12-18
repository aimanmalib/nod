import type { EscalationConfig } from "@/src/config/schema";
import type { Fired, SlaEffect } from "@/src/escalation/sla";
import type { Escalation } from "@/src/escalation/store";
import { creditUse, deliverCard, isJudge } from "./cards";
import { syncContact } from "./contacts";
import type { Ctx } from "./desk";
import { fill, guestTemplate, textsFor } from "./texts";
import { placeCall } from "./voice";

// What each SLA ladder step does on WhatsApp (PRD §5.5 step 5, wired here in P7):
//   remind_primary → the card again to the primary manager, with a fresh link
//   notify_backup  → the card to every backup manager
//   update_guest   → nod_request_notice_<lang> to the guest; their reply gets check_status: still open, being followed up
//   expire         → nod_request_notice_<lang>; their reply gets check_status: the type's on_expire text
//   voice_call     → a Kipps Voice Agent call to the primary manager (./voice.ts); off until gate G-v opens (sla.voice_enabled)
// After every step the guest's Kipps contact gets the request's new state (./contacts.ts).
// Messages go only to the guest who started the chat and to managers in the managers list (Kipps terms: no spam).

/** The guest's update text for a fired step, in the guest's language file. */
export function guestUpdateText(ctx: Ctx, esc: Escalation, step: Pick<Fired, "action" | "outcome">): string | null {
  const { t } = textsFor(ctx.langs, esc.guest_lang, ctx.nod.kipps.template_lang_fallback);
  if (step.action === "update_guest") return t.update.waiting;
  if (step.action !== "expire") return null;
  const outcome = (step.outcome ?? "decline") as EscalationConfig["types"][keyof EscalationConfig["types"]]["on_expire"];
  const room = esc.booking_code ? ctx.pms.booking(esc.booking_code)?.room : undefined;
  return fill(t.expire[outcome], { room, office_from: ctx.nod.sla.office_hours.from });
}

/**
 * Tell the guest there is news on a request. The template carries the request id only (D44: Meta filed the templates that
 * carried the update text as Marketing, twice); the guest's reply reaches the agent, whose check_status reads the update.
 */
export async function messageGuest(ctx: Ctx, esc: Escalation, why: string) {
  const to = ctx.phones.get(esc.id);
  if (!to) {
    ctx.log.append({ kind: "kipps.guest_update_skipped", booking_code: esc.booking_code, ref: esc.id, data: { why, reason: "no_contact" } });
    return;
  }
  const template_name = guestTemplate(ctx.nod.kipps, esc.guest_lang);
  const r = await ctx.client.sendTemplate({ to, template_name, parameters: { body: [esc.id] } }, creditUse());
  ctx.log.append({
    kind: r.ok ? "kipps.guest_updated" : "kipps.send_failed",
    booking_code: esc.booking_code,
    ref: esc.id,
    data: { why, template: template_name, ...(r.ok ? { attempts: r.attempts } : { reason: r.reason }) },
  });
}

export function deskEffect(ctx: Ctx): SlaEffect {
  const send = stepEffect(ctx);
  // Each ladder step moves the request on, so after the step the guest's contact carries the new state (D-N17).
  return async (esc, step) => {
    await send(esc, step);
    await syncContact(ctx, esc);
  };
}

function stepEffect(ctx: Ctx): SlaEffect {
  return async (esc, step) => {
    const toManagers = step.action === "remind_primary" || step.action === "notify_backup";
    if (toManagers && isJudge(ctx, esc.booking_code)) {
      // The judge plays the manager and already has the link in the chat: no message to a real manager's phone.
      ctx.log.append({ kind: "kipps.card_skipped", booking_code: esc.booking_code, ref: esc.id, data: { step: step.action, reason: "judge_chat" } });
      return;
    }
    switch (step.action) {
      case "remind_primary": {
        const m = ctx.managers.primary;
        if (m) await deliverCard(ctx, esc, m, step.action);
        return;
      }
      case "notify_backup":
        for (const m of ctx.managers.backups) await deliverCard(ctx, esc, m, step.action);
        return;
      case "update_guest":
      case "expire": {
        if (guestUpdateText(ctx, esc, step)) await messageGuest(ctx, esc, step.action);
        return;
      }
      case "voice_call":
        await placeCall(ctx, esc);
        return;
    }
  };
}
