import { bestMatch } from "@/src/learn/match";
import { knownAnswers } from "@/src/learn/store";
import { textsFor } from "../texts";
import { answerDecision, bookingOf, unansweredDecision } from "./answered";
import { bad, ok, text, type Fn } from "./shape";

// answer_lookup(question_en, topic?, lang): the property FAQ (config/property.<id>.json faq) matched by topic or by word
// overlap, then the answers a manager taught once, by word overlap (src/learn). The answer is in English: the agent says it in the guest's language. No match tells the agent
// to send the question to the manager with request_action type unknown_question.

export const answerLookup: Fn = (ctx, input) => {
  const q = text(input.question_en);
  if (!q) return bad("missing_parameters", "question_en is required");
  const m = bestMatch(q, text(input.topic) || undefined, knownAnswers(ctx.policy.property.faq, ctx.learn), ctx.nod.learn);
  ctx.log.append({ kind: "desk.answer_lookup", data: { found: Boolean(m), topic: m?.topic ?? null, source: m?.source ?? null, learned_id: m?.id ?? null } });
  // source: "faq" (config/property.<id>.json) or "learned" (a manager's answer, taught once); an answer has no policy clause.
  // A decision the guest has not heard yet rides along (X2a, ./answered.ts): `reply` carries it, `answered_request` names it.
  const prior = unansweredDecision(ctx, bookingOf(ctx, input));
  const decision = prior ? { answered_request: prior.id, said: answerDecision(ctx, prior, "answer_lookup") } : null;
  if (m) {
    const body = { found: true, topic: m.topic ?? null, answer_en: m.answer_en, source: m.source ?? "faq", clause: null, score: Number(m.score.toFixed(2)) };
    return ok(decision ? { ...body, answered_request: decision.answered_request, reply: decision.said } : body);
  }
  const { t } = textsFor(ctx.langs, text(input.lang) || undefined, ctx.nod.kipps.template_lang_fallback);
  const none = decision ? { answered_request: decision.answered_request, reply: `${decision.said}\n${t.answer.none}` } : { reply: t.answer.none };
  return ok({ found: false, next: "request_action", type: "unknown_question", ...none });
};
