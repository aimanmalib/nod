import { parseScore } from "@/src/csat/store";
import type { Ctx } from "../desk";
import { saveContact } from "../contacts";
import { textsFor } from "../texts";
import { bad, ok, text, type Fn } from "./shape";

// record_csat(escalation_id, score, phone): the guest's 1–5 answer to the satisfaction question (PRD §3.2 G-c). The agent calls
// it when the guest replies with a number after nod_csat_<lang>. Only a question the desk actually sent can be answered, and
// only a whole number from 1 to 5 is kept; the score goes on the guest's Kipps contact (custom field csat, D-N17) after the reply.

const reply = (ctx: Ctx, lang: string | undefined, key: "thanks" | "ask_again") =>
  textsFor(ctx.langs, lang, ctx.nod.kipps.template_lang_fallback).t.csat[key];

export const recordCsat: Fn = (ctx, input) => {
  const id = text(input.escalation_id);
  if (!id) return bad("missing_parameters", "escalation_id is required");
  const survey = ctx.csat.get(id);
  const lang = text(input.guest_lang) || survey?.guest_lang;
  const score = parseScore(input.score);
  if (score === null) return { status: 400, body: { ok: false, error: "bad_score", detail: "score is one whole number from 1 to 5", reply: reply(ctx, lang, "ask_again") } };
  const r = ctx.csat.score(id, score);
  if (!r.ok) return ok({ recorded: false, reason: r.error });
  const phone = text(input.phone) || ctx.phones.get(id);
  const base = { booking_code: r.survey.booking_code, ref: id };
  return ok({ recorded: true, score, reply: reply(ctx, lang, "thanks") }, () => saveContact(ctx, phone, { csat: score }, [], base));
};
