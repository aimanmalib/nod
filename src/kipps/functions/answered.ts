import type { Escalation } from "@/src/escalation/store";
import type { Ctx } from "../desk";
import { knownJudgeStay } from "./judge-stay";
import { statusReply } from "./status";
import { text, type Input } from "./shape";

// The decision back to the guest in the chat (X2a, KJ26, D80). Kipps sends a WhatsApp message only when the guest writes, and the
// live runs showed check_status and manager_inbox never reaching this server; request_action and answer_lookup did. So the
// first of those two calls after a manager decided, for the same booking, carries the decision in its `reply` (in the guest's
// language, config/lang/*.json), and `answered_request` names the request so the live run reader can tell this answer from any
// other call (config/live-run.json escalation step guest_answered, same_request). Each request is answered this way once: the
// event `guest.answered` marks it.

export const ANSWERED_EVENT = "guest.answered";

/** States in which the guest has a decision to hear: a manager decided, the decision ran, or the default applied at expiry. */
const FINAL = new Set(["decided", "executed", "closed", "expired"]);

/** The booking the call is about: the code passed, else the sender's sandbox stay (judge mode by phone). */
export function bookingOf(ctx: Ctx, input: Input): string {
  const code = text(input.booking_code).toUpperCase();
  if (code) return code;
  const phone = text(input.phone);
  return (phone && knownJudgeStay(ctx, phone)?.code) || "";
}

/** Does the request carry a decision the guest can be told? */
export const hasDecision = (esc: Escalation) => FINAL.has(esc.state) && (Boolean(esc.outcome) || esc.state === "expired");

/** The booking's newest request when it has a decision the guest has not been given in the chat yet. */
export function unansweredDecision(ctx: Ctx, code: string): Escalation | null {
  if (!code) return null;
  const esc = ctx.store.latestFor(code);
  if (!esc || !hasDecision(esc)) return null;
  return ctx.store.hasEvent(esc.id, ANSWERED_EVENT) ? null : esc;
}

/** Mark the request answered by `fn` and return the guest's sentence about its decision. */
export function answerDecision(ctx: Ctx, esc: Escalation, fn: string): string {
  ctx.log.append({ kind: ANSWERED_EVENT, booking_code: esc.booking_code, ref: esc.id, data: { fn, state: esc.state, outcome: esc.outcome } });
  return statusReply(ctx, esc);
}
