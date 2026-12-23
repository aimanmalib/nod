import { bestMatch } from "@/src/learn/match";
import { knownAnswers } from "@/src/learn/store";
import { decide, dedupeKey, missingFields, overLimit } from "@/src/policy/engine";
import type { EscalationType, Fields, Request } from "@/src/policy/types";
import type { Ctx } from "../desk";
import { digits, phoneHash } from "../managers";
import { fill, hintText, textsFor } from "../texts";
import { act, toManager } from "./act";
import { answerDecision, bookingOf, sameAskAgain, supersede, unansweredDecision } from "./answered";
import { escalate, judgeLink } from "./escalate";
import { currentStayCode, judgeStayFor, knownJudgeStay } from "./judge-stay";
import { META, ok, text, type Fn, type FnResult, type Input } from "./shape";

// request_action(type, booking_code, details{} or flat fields, guest_lang | lang, guest_text, ask_en, tried, sentiment, phone): the one function that changes
// something. The policy engine decides (D6); the desk acts alone when allowed, refuses with the clause, asks for a missing
// field, or opens an escalation and sends the manager's card after answering (./escalate.ts).

export function fieldsOf(input: Input): Fields {
  const f: Fields = {};
  // The type's fields may come flat or inside `details{}` (PRD §5.2); a flat value wins over the same name in details.
  const details = input.details && typeof input.details === "object" && !Array.isArray(input.details) ? (input.details as Input) : {};
  for (const [k, v] of Object.entries({ ...details, ...input })) {
    if (META.has(k)) continue;
    if (typeof v === "string") f[k] = v.trim();
    else if (typeof v === "number" || v === null) f[k] = v;
  }
  if (typeof f.booking_code === "string") f.booking_code = f.booking_code.toUpperCase();
  return f;
}

/** Fields the type takes from the guest's own words when the agent left them empty (config `fill_from_text`, X3a): a guest who
 * asks for a person is handed over, not asked why. The agent's English summary stands in when the guest's words are missing. */
export function fillFromText(ctx: Ctx, type: EscalationType, f: Fields, input: Input): Fields {
  const words = text(input.guest_text) || text(input.ask_en);
  if (!words) return f;
  for (const name of ctx.policy.escalation.types[type].fill_from_text ?? [])
    if (f[name] === undefined || f[name] === null || String(f[name]).trim() === "") f[name] = words;
  return f;
}

/** Fields the type takes from the guest's own stay when nobody named them (config `fill_from_stay`): a guest whose AC died and who
 * names no room type is asking for a room like the one they have, not for a question back. «any» and the like (config `unnamed`)
 * name nothing: on 23 December the agent passed «any» and the move went to the manager as another room type (D153). */
export function fillFromStay(ctx: Ctx, type: EscalationType, f: Fields, code: string | undefined): void {
  const { fill_from_stay = {}, unnamed = [] } = ctx.policy.escalation.types[type];
  const booking = code ? (ctx.pms.facts(code, []).booking as Record<string, unknown> | undefined) : undefined;
  for (const [name, from] of Object.entries(fill_from_stay)) {
    const said = String(f[name] ?? "").toLowerCase().replace(/[_-]+/g, " ").trim();
    if (!said || unnamed.includes(said)) f[name] = text(booking?.[from]) || null;
  }
}

/** The guest's language: what the agent passed, else the booking's, else the fallback file. */
export function guestLang(ctx: Ctx, input: Input, code: string | undefined) {
  return text(input.lang) || text(input.guest_lang) || (code && ctx.pms.booking(code)?.lang) || ctx.nod.kipps.template_lang_fallback;
}

function stayFor(ctx: Ctx, req: Request, phone: string, input: Input) {
  if (missingFields(req, ctx.policy).includes("booking_code"))
    return judgeStayFor(ctx, phone, text(input.lang) || text(input.guest_lang) || ctx.nod.kipps.template_lang_fallback);
  const booking = knownJudgeStay(ctx, phone);
  return booking && { booking, started: false };
}

/** No type, or one the server does not know (a photo came that way on 22 December, D152): ask the guest one question instead of
 *  answering the agent with an error. Nothing is opened and no judge stay starts; the call counts like any other. */
function askWhat(ctx: Ctx, input: Input): FnResult {
  const code = bookingOf(ctx, input) || undefined;
  const now = ctx.now().getTime();
  const busy = overLimit(ctx.rate.load(code, now), ctx.policy);
  ctx.rate.hit(code, now);
  const { t } = textsFor(ctx.langs, guestLang(ctx, input, code), ctx.nod.kipps.template_lang_fallback);
  if (busy) return tooBusy(busy.scope, t.hint.busy);
  const passed = text(input.type);
  ctx.log.append({ kind: "desk.no_type", booking_code: code ?? null, data: { passed: /^[a-z_]{0,40}$/.test(passed) ? passed : "?" } });
  return ok({ result: "needs_info", missing: ["type"], reply: t.hint.ask_what });
}

const tooBusy = (scope: string, reply: string): FnResult => ({ status: 429, body: { ok: false, result: "busy", scope, reply } });

export const requestAction: Fn = (ctx, input) => {
  const type = text(input.type);
  const types = Object.keys(ctx.policy.escalation.types);
  if (!types.includes(type)) return askWhat(ctx, input);
  const phone = text(input.phone);
  const req: Request = {
    type: type as EscalationType,
    fields: fillFromText(ctx, type as EscalationType, fieldsOf(input), input),
    ...(digits(phone) ? { sender: phoneHash(phone, ctx.secret) } : {}),
  };
  // An old judge stay code from earlier in the chat becomes the sender's current stay (D101).
  if (typeof req.fields.booking_code === "string" && req.fields.booking_code)
    req.fields.booking_code = currentStayCode(ctx, req.fields.booking_code, phone);
  let code = text(req.fields.booking_code) || undefined;
  // No booking code but the sender's number: in judge mode by phone the sender gets a sandbox stay instead of «booking code?» (D49).
  // A request that needs no booking code (a person, safety, a question) never starts a stay, but it belongs to the one the sender
  // already has: that sender is a judge, and is not handed to a person nobody plays (D133).
  const stay = !code && phone && ctx.nod.judge.by_phone ? stayFor(ctx, req, phone, input) : undefined;
  if (stay) req.fields.booking_code = code = stay.booking.code;
  fillFromStay(ctx, type as EscalationType, req.fields, code);

  const now = ctx.now().getTime();
  const load = ctx.rate.load(code, now);
  ctx.rate.hit(code, now);
  // A manager decided this booking's last request and the guest has not heard it in the chat (X2a, ./answered.ts): the same type
  // again is the guest asking how it went, so the decision is the whole answer; any other request carries it in front. Judge
  // mode differs when that decision is old or nobody made it (D121), and so does a request that ran out to a person (D132).
  let prior = unansweredDecision(ctx, code ?? "", type);
  while (prior?.type === type && sameAskAgain(ctx, prior) === "replace") {
    supersede(ctx, prior);
    prior = unansweredDecision(ctx, code ?? "", type);
  }
  if (prior?.type === type && sameAskAgain(ctx, prior) === "answer") {
    const said = answerDecision(ctx, prior, "request_action");
    return ok({ result: "answered", escalation_id: prior.id, answered_request: prior.id, state: prior.state, outcome: prior.outcome, reply: said });
  }
  const pending = ctx.store.incompleteFor(dedupeKey(req));
  const open = ctx.store.openList().filter((o) => o.id !== pending?.id) as { id: string; type: EscalationType; key: string }[];
  const facts = ctx.pms.facts(code ?? "", open);
  if (type === "unknown_question")
    facts.answer_found = Boolean(bestMatch(text(req.fields.question_en), text(req.fields.topic) || undefined, knownAnswers(ctx.policy.property.faq, ctx.learn), ctx.nod.learn));

  let d = decide(req, facts, load, ctx.policy);
  let answer: string | undefined;
  if (d.kind === "auto") {
    const done = act(ctx, req, d);
    if (done.ok) answer = done.answer;
    else d = toManager(ctx, d, done.reason);
  }
  ctx.log.append({ kind: "desk.decided", booking_code: code ?? null, data: { type, kind: d.kind, reason: "reason" in d ? d.reason : null, sentiment: text(input.sentiment) || null } });

  const lang = guestLang(ctx, input, code);
  const { t } = textsFor(ctx.langs, lang, ctx.nod.kipps.template_lang_fallback);
  const reply = (extra: { etaMin?: number; escalationId?: string } = {}) =>
    hintText(d, t, { property: ctx.policy.property, fields: req.fields, answer, ...extra });

  const outcome = (): FnResult => {
    switch (d.kind) {
      case "busy":
        return tooBusy(d.scope, reply());
      case "needs_info":
        return ok({ result: "needs_info", missing: d.missing, reply: reply() });
      case "duplicate":
        return ok({ result: "duplicate", escalation_id: d.of, ...judgeLink(ctx, d.of, reply(), t) });
      case "refuse":
        return ok({ result: "refused", reason: d.reason, clause: d.clause.text, detail: d.detail ?? {}, reply: reply() });
      case "auto":
        return ok({ result: "done", reason: d.reason, detail: d.detail ?? {}, ...(answer ? { answer_en: answer } : {}), reply: reply() });
      case "manager":
        return escalate(ctx, { req, d, input, lang, reply, t, pending });
    }
  };
  const res = outcome();
  if (prior) {
    const said = answerDecision(ctx, prior, "request_action", res.body.result !== "needs_info");
    res.body.answered_request = prior.id;
    // A judge asking for a person again hears «I stay here» once, not twice.
    const now = typeof res.body.reply === "string" ? res.body.reply : "";
    res.body.reply = now.includes(said) ? now : `${said}\n${now}`.trimEnd();
  }
  if (!stay) return res;
  // The guest learns the stay once, in front of the answer; the agent gets the code to use from here on.
  const b = stay.booking;
  res.body.judge_stay = { booking_code: b.code, last_name: b.last_name, room: b.room, started: stay.started };
  if (stay.started && typeof res.body.reply === "string")
    res.body.reply = `${fill(t.judge.auto_intro, { code: b.code, last_name: b.last_name, room: b.room })}\n${res.body.reply}`;
  return res;
};
