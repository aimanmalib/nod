import { tx } from "@/src/db/open";
import { isDecidable } from "@/src/escalation/machine";
import type { Ctx } from "@/src/kipps/desk";
import { messageGuest } from "@/src/kipps/effect";
import { textsFor } from "@/src/kipps/texts";
import type { Learned } from "./store";

// The manager answers a new question (an unknown_question escalation): the request is decided and closed, the answer is
// saved for future guests unless the manager unticks "Save for future guests" (PRD §5.6), and the first guest gets the
// answer in English after a short line in their own language (D-N10). The decision page (/d/) calls this; so does the
// offline scenario suite. The guest's message goes out after the caller has answered (`later`), like a manager's card.

export type Answered = { ok: true; learned: Learned | null; later: () => Promise<void> } | { ok: false; error: string };

export function answerQuestion(ctx: Ctx, escalationId: string, a: { answer_en: string; by: string; save?: boolean }): Answered {
  const esc = ctx.store.get(escalationId);
  if (!esc) return { ok: false, error: "not_found" };
  if (esc.type !== "unknown_question") return { ok: false, error: "not_a_question" };
  const answer = a.answer_en.replace(/\s+/g, " ").trim();
  if (!answer) return { ok: false, error: "empty_answer" };
  if (!isDecidable(esc.state, esc.outcome)) return { ok: false, error: "not_decidable" };
  const question = String(esc.fields.question_en ?? "").trim() || esc.ask_en;
  const topic = String(esc.fields.topic ?? "") || null;
  // Decision, saved answer and close land together or not at all.
  const learned = tx(ctx.db, () => {
    ctx.store.decide(esc.id, { outcome: "approved", by: a.by, choice: "answered" });
    const l = a.save === false ? null : ctx.learn.teach({ question_en: question, answer_en: answer, topic, escalation_id: esc.id, by: a.by });
    ctx.store.move(esc.id, "executed", {}, { learned_id: l?.id ?? null });
    ctx.store.move(esc.id, "closed");
    return l;
  });
  const { t } = textsFor(ctx.langs, esc.guest_lang, ctx.nod.kipps.template_lang_fallback);
  const decided = ctx.store.get(esc.id)!;
  return { ok: true, learned, later: () => messageGuest(ctx, decided, `${t.update.learned_intro} ${answer}`, "answered") };
}
