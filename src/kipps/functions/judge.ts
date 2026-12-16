import { randomInt } from "node:crypto";
import { PmsError } from "@/src/pms/port";
import { fill, textsFor } from "../texts";
import { ok, text, type Fn } from "./shape";

// judge_mode(name?, lang): a sandbox stay for a judge (D-N13, config/nod.json judge). A new booking NOD-J#### in the judge room,
// last name "Judge", with the seeded fault in the room, and three messages to try. Requests on it run on the fast SLA clock
// and return the decision link in the same chat (./escalate.ts).

export const judgeMode: Fn = (ctx, input) => {
  const j = ctx.nod.judge;
  const lang = text(input.lang) || text(input.guest_lang) || ctx.nod.kipps.template_lang_fallback;
  const name = text(input.name).slice(0, 40) || j.last_name;
  let code = "";
  for (let tries = 0; tries < 20 && !code; tries++) {
    const candidate = `${j.code_prefix}${String(randomInt(0, 10_000)).padStart(4, "0")}`;
    if (!ctx.pms.booking(candidate)) code = candidate;
  }
  if (!code) throw new PmsError("exists", "no free judge booking code");
  const b = ctx.pms.addBooking({ code, guest_name: name, last_name: j.last_name, lang, room: j.room, nights: j.nights });
  ctx.pms.reportIssue(j.room, j.seeded_issue);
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
