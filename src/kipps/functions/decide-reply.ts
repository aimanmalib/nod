import { decideByCode, optionsFor, type Choice, type DecideError } from "@/src/escalation/decide";
import { addWrong, codeFor, codeUntil, sameCode, wrongTries, type CodeRule } from "@/src/escalation/reply-code";
import type { Escalation } from "@/src/escalation/store";
import { CHAT, cardInput, isJudge } from "../cards";
import type { Ctx } from "../desk";
import { digits } from "../managers";
import { refusedReplyLine } from "../refused-log";
import { fill, textsFor, type Vars } from "../texts";
import { knownJudgeStay } from "./judge-stay";
import { bad, ok, text, type Fn, type FnResult } from "./shape";

// decide_request(choice, code, note, phone): the duty manager decides by replying «approve 4821», «change 4821 <offer>» or
// «decline 4821 <reason>» in the bot's own WhatsApp chat (Q3, D100) — no second number, no template, no page. Accepted only when
// BOTH hold: the sender is a manager in state/managers.json, or the judge-mode chat that opened the request (its sandbox stay or
// its stored number, D92); and the code is the one on that request's card (./reply-code.ts), not expired, not spent, and the
// request has not taken decide_reply.wrong_max wrong codes. A guest who types «approve <the right code>» is refused before the
// code is even looked at, and a refused sender never counts against the limit (a guest cannot lock the manager out).

type Pool = { by: string; open: Escalation[] };

/** The requests this sender may decide, and who they decide as; null = not a manager and no judge request of theirs open. */
function senderPool(ctx: Ctx, phone: string): Pool | null {
  const d = digits(phone);
  if (!d) return null;
  const open = ctx.store.decidable();
  const m = ctx.managers.list.find((x) => digits(x.phone) === d);
  if (m) return { by: m.id, open };
  const stay = knownJudgeStay(ctx, phone)?.code;
  const mine = open.filter((e) => isJudge(ctx, e.booking_code) && (e.booking_code === stay || digits(ctx.phones.get(e.id) ?? "") === d));
  return mine.length ? { by: CHAT, open: mine } : null;
}

const norm = (s: string) => s.toLowerCase().replace(/[_\s]+/g, " ").trim();

/** The option whose id or English label the manager's note names. */
function named(note: string, ids: string[], label: (id: string) => string): string | undefined {
  const n = norm(note);
  if (!n) return undefined;
  return ids.find((id) => n.includes(norm(id)) || n.includes(norm(label(id))) || (n.length >= 3 && norm(label(id)).includes(n)));
}

function refuse(ctx: Ctx, result: string, reply?: string, ref?: string): FnResult {
  ctx.log.append({ kind: "decide.reply_refused", ref: ref ?? null, data: { reason: result } });
  console.warn(refusedReplyLine(result));
  return ok(reply ? { result, reply } : { result });
}

const AFTER: Partial<Record<DecideError, keyof Ctx["nod"]["decide_reply"]["replies"]>> = {
  used: "closed",
  already_decided: "closed",
  not_found: "closed",
  bad_choice: "not_open",
  no_room: "not_possible",
  not_possible: "not_possible",
};

export const decideRequest: Fn = (ctx, input) => {
  const cfg = ctx.nod.decide_reply;
  const R = cfg.replies;
  const s = senderPool(ctx, text(input.phone));
  if (!s) return refuse(ctx, "not_allowed");
  const outcome = cfg.choices[text(input.choice).toLowerCase()];
  const code = text(input.code).replace(/\s/g, "");
  if (!outcome || !/^\d+$/.test(code)) return bad("missing_parameters", "choice (approve, change or decline) and the card's code are required");

  const now = ctx.now();
  const rule: CodeRule = { secret: ctx.secret, digits: cfg.code_digits, ttlMin: ctx.nod.links.ttl_min };
  const id = text(input.escalation_id);
  const pool = id ? s.open.filter((e) => e.id === id) : s.open;
  const locked = (e: Escalation) => wrongTries(ctx.db, e.id) >= cfg.wrong_max;
  const hits = pool.filter((e) => sameCode(codeFor(e, rule), code));
  if (!hits.length) {
    const open = pool.filter((e) => !locked(e));
    for (const e of open) addWrong(ctx.db, e.id, now);
    const all = pool.length > 0 && pool.every(locked);
    return refuse(ctx, all ? "locked" : "wrong_code", all ? R.locked : R.wrong_code);
  }
  if (hits.length > 1) return refuse(ctx, "ambiguous", R.ambiguous);
  const esc = hits[0];
  if (locked(esc)) return refuse(ctx, "locked", R.locked, esc.id);
  if (now.getTime() >= codeUntil(esc, rule.ttlMin)) return refuse(ctx, "expired", R.expired, esc.id);

  const en = textsFor(ctx.langs, "en", ctx.nod.kipps.template_lang_fallback).t;
  const o = optionsFor(ctx, esc);
  const note = text(input.note);
  let choice: Choice;
  if (outcome === "changed") {
    const offer = named(note, o.offers, (x) => fill(en.offer[x] ?? x, esc.fields as Vars));
    if (!offer) {
      const offers = o.offers.map((x) => fill(en.offer[x] ?? x.replace(/_/g, " "), esc.fields as Vars)).join("; ");
      return ok({ result: "pick_offer", escalation_id: esc.id, reply: fill(R.pick_offer, { code, offers: offers || "-" }) });
    }
    choice = { outcome, offer };
  } else if (outcome === "declined") {
    const reason = named(note, o.reasons, (x) => en.decline_reason[x] ?? x) ?? o.reasons[0];
    if (!reason) return refuse(ctx, "not_open", R.not_open, esc.id);
    choice = { outcome, reason };
  } else choice = { outcome };

  const r = decideByCode(ctx, esc.id, choice, s.by);
  if (!r.ok) return refuse(ctx, r.error, R[AFTER[r.error] ?? "not_possible"], esc.id);
  ctx.log.append({ kind: "decide.reply", booking_code: esc.booking_code, ref: esc.id, data: { outcome, by: s.by } });
  const c = cardInput(ctx, esc, "");
  return ok({ result: "recorded", escalation_id: esc.id, outcome, reply: fill(R.recorded, { decision: outcome, need: c.need, room: c.room }) }, r.later);
};
