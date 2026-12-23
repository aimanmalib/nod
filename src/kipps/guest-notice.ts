import type { NoticeToken } from "@/src/config/alert-schema";
import { oneLine } from "@/src/escalation/card";
import type { Escalation } from "@/src/escalation/store";
import { cardInput, isJudge } from "./cards";
import type { Ctx } from "./desk";
import { messageGuest } from "./effect";
import { hookFields, hookStop, postHook } from "./webhook";

// Telling the guest that their request was decided (D152). The usual way is the WhatsApp template from the hotel's number
// (./effect.ts), which Meta refuses to deliver today. With config/nod.json kipps.guest_notice on, a second Kipps workflow is
// asked first, and the template is sent only when that call was not accepted, so a guest never gets both. An accepted call is
// no proof that a message arrived: the decision is still told in the chat when the guest next writes (functions/answered.ts).
// Nothing here can change the decision, which is already written.

/** Ask the workflow to write to the guest. True when Kipps accepted the call for this request, now or before. */
async function sendNotice(ctx: Ctx, esc: Escalation): Promise<boolean> {
  const cfg = ctx.nod.kipps.guest_notice;
  if (!cfg.enabled || (!cfg.include_judge && isJudge(ctx, esc.booking_code))) return false;
  if (ctx.store.hasEvent(esc.id, "notice.sent")) return true;
  const log = (what: "sent" | "failed" | "skipped", data: Record<string, string | number | null>) =>
    ctx.log.append({ kind: `notice.${what}`, booking_code: esc.booking_code, ref: esc.id, data });
  const phone = ctx.phones.get(esc.id);
  const stop = phone ? hookStop(ctx, "notice", cfg) : "no_contact";
  if (stop) {
    log("skipped", { reason: stop });
    return false;
  }
  const vars: Record<NoticeToken, string> = {
    room: oneLine(cardInput(ctx, esc, "").room) || ctx.nod.card.unknown_room,
    ref: esc.id,
    outcome: (esc.outcome ?? "").replace(/_/g, " "),
  };
  const r = await postHook(ctx, cfg, { phone, custom_fields: hookFields(cfg.fields, vars) });
  log(r.ok ? "sent" : "failed", { status: r.status ?? null, ...(r.ok ? {} : { reason: r.reason }) });
  return r.ok;
}

/** The guest's message after a manager's decision: the workflow when it is on and accepts, else the template. */
export async function tellDecision(ctx: Ctx, esc: Escalation, why: string): Promise<void> {
  if (!(await sendNotice(ctx, esc))) await messageGuest(ctx, esc, why);
}
