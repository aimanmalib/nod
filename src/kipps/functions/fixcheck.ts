import { parseAnswer } from "@/src/fixcheck/runner";
import { reopen } from "@/src/followup/reopen";
import type { Ctx } from "../desk";
import { textsFor } from "../texts";
import { bad, ok, text, type Fn } from "./shape";

// record_fix_check(escalation_id, answer, phone): the guest's Yes / No to «Is it working now?» (nod_fix_check_<lang>, JG8, D34).
// Yes is kept. No reopens the request once, one step up in priority unless already P1/P0, with a second card to the manager that carries the first
// attempt (src/followup/reopen.ts); in judge mode the new decision link comes back in this chat.

type Key = "thanks" | "reopened" | "ask_again";
const reply = (ctx: Ctx, lang: string | undefined, key: Key) => textsFor(ctx.langs, lang, ctx.nod.kipps.template_lang_fallback).t.fix_check[key];

export const recordFixCheck: Fn = (ctx, input) => {
  const id = text(input.escalation_id);
  if (!id) return bad("missing_parameters", "escalation_id is required");
  const check = ctx.fixChecks.get(id);
  const lang = text(input.guest_lang) || check?.guest_lang;
  const answer = parseAnswer(ctx, input.answer);
  if (!answer) return { status: 400, body: { ok: false, error: "bad_answer", detail: "answer is yes or no", reply: reply(ctx, lang, "ask_again") } };
  const r = ctx.fixChecks.answer(id, answer);
  if (!r.ok) return ok({ recorded: false, reason: r.error });
  if (answer === "yes") return ok({ recorded: true, answer, reopened: false, reply: reply(ctx, lang, "thanks") });

  const phone = text(input.phone);
  if (phone && !ctx.phones.has(id)) ctx.phones.set(id, phone);
  const again = reopen(ctx, id, { kind: "fix_check" });
  if (!again) return ok({ recorded: true, answer, reopened: false, reply: reply(ctx, lang, "reopened") });
  ctx.fixChecks.reopened(id, again.esc.id);
  return ok(
    { recorded: true, answer, reopened: true, escalation_id: again.esc.id, priority: again.esc.priority, ...(again.link ? { decision_link: again.link } : {}), reply: reply(ctx, lang, "reopened") },
    again.later,
  );
};
