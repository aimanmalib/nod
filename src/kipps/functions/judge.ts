import { fill, textsFor } from "../texts";
import { newJudgeStay } from "./judge-stay";
import { ok, text, type Fn } from "./shape";

// judge_mode(name?, lang, phone?): a sandbox stay for a judge (D-N13, config/nod.json judge). A new booking NOD-J#### in the judge
// room, last name "Judge", with the seeded fault in the room, and three messages to try. Requests on it run on the fast SLA clock
// and return the decision link in the same chat (./escalate.ts). With `phone`, later requests from that sender without a booking
// code use this stay (./judge-stay.ts).

export const judgeMode: Fn = (ctx, input) => {
  const j = ctx.nod.judge;
  const lang = text(input.lang) || text(input.guest_lang) || ctx.nod.kipps.template_lang_fallback;
  const b = newJudgeStay(ctx, text(input.name).slice(0, 40), lang, text(input.phone));
  const { t } = textsFor(ctx.langs, lang, ctx.nod.kipps.template_lang_fallback);
  return ok({
    booking_code: b.code,
    last_name: b.last_name,
    room: b.room,
    fast_clock: j.fast_clock,
    try_messages: j.try_messages,
    reply: `${fill(t.judge.intro, { code: b.code, last_name: b.last_name, room: b.room })}\n${j.try_messages.map((m) => `• ${m}`).join("\n")}`,
  });
};
