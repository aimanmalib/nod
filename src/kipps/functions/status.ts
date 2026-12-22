import { isDecidable, WITH_PERSON } from "@/src/escalation/machine";
import type { Escalation } from "@/src/escalation/store";
import type { Ctx } from "../desk";
import { fill, textsFor } from "../texts";
import { contactTag } from "../contacts";
import { isJudge } from "../cards";
import { guestUpdateText } from "../effect";
import { bad, ok, text, type Fn } from "./shape";
import { ANSWERED_EVENT, hasDecision } from "./answered";

// check_status(escalation_id | booking_code, lang): where a request stands, in words for the guest. `handover: true` when a
// manager took it over or the card could not be delivered (the agent hands the chat to a person), never in judge mode. `contact_tag` once the
// request is final: the agent tags the guest's contact with it through the built-in Tag Contact function (D-N15).

/** The sentence for the guest about where the request stands (also the guest update after a decision on /d/). */
export function statusReply(ctx: Ctx, esc: Escalation): string {
  const { t } = textsFor(ctx.langs, esc.guest_lang, ctx.nod.kipps.template_lang_fallback);
  // Nobody takes over a judge's chat (D133): where a guest would hear that a person is with them, the judge hears that the agent stays.
  if (isJudge(ctx, esc.booking_code) && (esc.outcome === "taken_over" || esc.outcome === WITH_PERSON)) return t.judge.stays_here;
  if (esc.state === "expired")
    return guestUpdateText(ctx, esc, { action: "expire", outcome: esc.outcome }) ?? t.update.waiting;
  // A question the manager answered (src/learn/teach.ts): the answer in English after a short line in the guest's language.
  if (esc.choice === "answered" && esc.fields.answer_en) return `${t.update.learned_intro} ${esc.fields.answer_en}`;
  if (esc.outcome && esc.outcome in t.outcome && ["decided", "executed", "closed"].includes(esc.state)) {
    const offer = esc.choice ? (t.offer[esc.choice] ?? t.decline_reason[esc.choice]) : undefined;
    const detail = offer ? fill(offer, esc.fields as Record<string, string>) : "";
    return fill(t.outcome[esc.outcome as keyof typeof t.outcome], { detail }).trim();
  }
  return t.update.waiting;
}

export const checkStatus: Fn = (ctx, input) => {
  const id = text(input.escalation_id);
  const code = text(input.booking_code);
  if (!id && !code) return bad("missing_parameters", "escalation_id or booking_code is required");
  const esc = id ? ctx.store.get(id) : ctx.store.latestFor(code);
  if (!esc) return ok({ found: false });
  const handover = !isJudge(ctx, esc.booking_code) && (esc.outcome === "taken_over" || ctx.store.hasEvent(esc.id, "kipps.handover"));
  // A decided request is answered here as well (X2a): `answered_request` names it, and the first such answer is marked.
  const decided = hasDecision(esc);
  if (decided && !ctx.store.hasEvent(esc.id, ANSWERED_EVENT))
    ctx.log.append({ kind: ANSWERED_EVENT, booking_code: esc.booking_code, ref: esc.id, data: { fn: "check_status", state: esc.state, outcome: esc.outcome } });
  return ok({
    ...(decided ? { answered_request: esc.id } : {}),
    found: true,
    escalation_id: esc.id,
    type: esc.type,
    state: esc.state,
    outcome: esc.outcome,
    choice: esc.choice,
    waiting: isDecidable(esc.state, esc.outcome),
    handover,
    reply: statusReply(ctx, esc),
    contact_tag: contactTag(ctx.nod.kipps.contacts, esc),
  });
};
