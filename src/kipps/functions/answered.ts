import { WITH_PERSON } from "@/src/escalation/machine";
import type { Escalation } from "@/src/escalation/store";
import { isJudge } from "../cards";
import type { Ctx } from "../desk";
import { currentStayCode, knownJudgeStay } from "./judge-stay";
import { statusReply } from "./status";
import { text, type Input } from "./shape";
import { textsFor } from "../texts";

// The decision back to the guest in the chat (X2a, KJ26, D80). Kipps sends a WhatsApp message only when the guest writes, and the
// live runs showed check_status and manager_inbox never reaching this server; request_action and answer_lookup did. So the
// first of those two calls after a manager decided, for the same booking, carries the decision in its `reply` (in the guest's
// language, config/lang/*.json), and `answered_request` names the request so the live run reader can tell this answer from any
// other call (config/live-run.json escalation step guest_answered, same_request). Each request is answered this way once: the
// event `guest.answered` marks it.

export const ANSWERED_EVENT = "guest.answered";
/** An old judge-mode decision nobody asked about in time: a new ask of the same type took its place, so it is not told (D121). */
export const SUPERSEDED_EVENT = "guest.superseded";

/** States in which the guest has a decision to hear: a manager decided, the decision ran, or the default applied at expiry. */
const FINAL = new Set(["decided", "executed", "closed", "expired"]);

/** The booking the call is about: the code passed (an old judge stay becomes the sender's current one, D101), else the sender's sandbox stay (judge mode by phone). */
export function bookingOf(ctx: Ctx, input: Input): string {
  const code = text(input.booking_code).toUpperCase();
  const phone = text(input.phone);
  if (code) return currentStayCode(ctx, code, phone);
  return (phone && knownJudgeStay(ctx, phone)?.code) || "";
}

/** Does the request carry a decision the guest can be told? */
export const hasDecision = (esc: Escalation) => FINAL.has(esc.state) && (Boolean(esc.outcome) || esc.state === "expired");

/** Has the guest been told this request's decision? A manager deciding after an earlier answer (a request that ran out to its
 *  default and was then decided from a card) is news again, so the answer must come after the decision. */
export function told(ctx: Ctx, esc: Escalation, kinds = [ANSWERED_EVENT, SUPERSEDED_EVENT]): boolean {
  return kinds.some((kind) => {
    const at = ctx.store.lastEventAt(esc.id, kind);
    return at !== null && (!esc.decided_at || at >= esc.decided_at);
  });
}

const decidedAt = (e: Escalation) => e.decided_at ?? e.updated_at;

/** A decision on the booking the guest has not been given in the chat yet: any of its requests, not only the newest (the live
 *  try of D89 decided an older request while newer ones were open, and the guest never heard it). One of the same type as the
 *  call comes first; otherwise the most recently decided one. */
export function unansweredDecision(ctx: Ctx, code: string, type?: string): Escalation | null {
  if (!code) return null;
  const waiting = ctx.store.forBooking(code).filter((e) => hasDecision(e) && !told(ctx, e));
  const same = type ? waiting.find((e) => e.type === type) : undefined;
  return same ?? waiting.sort((a, b) => decidedAt(b).localeCompare(decidedAt(a)))[0] ?? null;
}

/** Mark the request answered by `fn` and return the guest's sentence about its decision, with the rating line under it. Pass
 *  `rate: false` when the same reply asks the guest something else: the rating then waits for the template. */
export function answerDecision(ctx: Ctx, esc: Escalation, fn: string, rate = true): string {
  ctx.log.append({ kind: ANSWERED_EVENT, booking_code: esc.booking_code, ref: esc.id, data: { fn, state: esc.state, outcome: esc.outcome } });
  return [statusReply(ctx, esc), rate ? ratingLine(ctx, esc) : ""].filter(Boolean).join("\n");
}

/** «How did we do? Reply 1 to 5.» in the guest's language, once per request a manager decided (T11, D136); "" otherwise. It
 *  opens the CSAT question, so record_csat takes the number and the template does not ask again. */
export function ratingLine(ctx: Ctx, esc: Escalation): string {
  const c = ctx.nod.csat.in_chat;
  if (!c.enabled || esc.state !== "closed" || c.skip_types.includes(esc.type) || !(c.outcomes as string[]).includes(esc.outcome ?? "")) return "";
  const q = { escalation_id: esc.id, booking_code: esc.booking_code, guest_lang: esc.guest_lang, due_at: ctx.now().toISOString() };
  return ctx.csat.askInChat(q, c.after_template) ? textsFor(ctx.langs, esc.guest_lang, ctx.nod.kipps.template_lang_fallback).t.csat.ask_in_chat : "";
}

/**
 * What the same ask again means once the earlier one has a decision (D121). `answer`: the guest asks how it went, so the
 * decision is the whole answer. A judge plays both sides and repeats the ask to see the loop, so in judge mode a request that
 * ran out is told and opened again (`carry`), and a decision older than judge.decision_fresh_min is left behind (`replace`).
 * Any guest's request that ran out to a person at the desk is told and opened again too: nobody came, so the guest who asks
 * again is handed over again (D132).
 */
export function sameAskAgain(ctx: Ctx, prior: Escalation): "answer" | "carry" | "replace" {
  if (!isJudge(ctx, prior.booking_code)) return prior.state === "expired" && prior.outcome === WITH_PERSON ? "carry" : "answer";
  const ageMin = (ctx.now().getTime() - Date.parse(decidedAt(prior))) / 60_000;
  if (ageMin > ctx.nod.judge.decision_fresh_min) return "replace";
  return prior.state === "expired" ? "carry" : "answer";
}

/** Leave an old decision behind: it is logged, and no later call carries it. */
export function supersede(ctx: Ctx, esc: Escalation) {
  ctx.log.append({ kind: SUPERSEDED_EVENT, booking_code: esc.booking_code, ref: esc.id, data: { state: esc.state, outcome: esc.outcome } });
}
