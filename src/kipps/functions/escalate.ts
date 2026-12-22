import type { GuestLang } from "@/src/config/schema";
import { isDecidable } from "@/src/escalation/machine";
import { ladderFor } from "@/src/escalation/sla";
import type { Escalation } from "@/src/escalation/store";
import { dedupeKey } from "@/src/policy/engine";
import type { Decision, Request } from "@/src/policy/types";
import { fill } from "../texts";
import { CHAT, cardFor, deliverCard, FIRST, isJudge, type CardMemo } from "../cards";
import { contactsOn, syncContact } from "../contacts";
import type { Ctx } from "../desk";
import { ok, text, type FnResult, type Input } from "./shape";
import { codeFor } from "@/src/escalation/reply-code";

// Opening an escalation (PRD §5.5 steps 1–4): store it, build the card with a signed link, start the SLA ladder, answer the
// agent, and only then send the card through Kipps. The answer says `handover: true` when the chat must go to a person now
// (safety, a guest asking for a person, or nobody to send the card to), so the agent calls Assign to Human Agent.
// Judge mode (D-N13): the judge plays the manager, so the decision link comes back in the same chat and no manager is messaged.
// Nobody would answer a judge who is handed over, so in judge mode `handover` stays false and the answer says so (D133).

type Manager = Extract<Decision, { kind: "manager" }>;

export type EscalateArgs = {
  req: Request;
  d: Manager;
  input: Input;
  lang: string;
  reply: (extra: { etaMin?: number; escalationId?: string }) => string;
  t: GuestLang;
  /** The same request, stopped at incomplete earlier: filled now instead of opening a second one. */
  pending: Escalation | null;
};

/** Card slots the agent fills through a request_action parameter. */
const SLOT_PARAM: Record<string, string> = { ask: "ask_en", tried: "tried", guest: "guest_name", room: "room" };

export function escalate(ctx: Ctx, a: EscalateArgs): FnResult {
  const { req, d, input } = a;
  const code = text(req.fields.booking_code) || null;
  const judge = isJudge(ctx, code);
  const memo: CardMemo = { reason: d.reason, policy: d.clause.text, ...(d.suggest ? { suggest: d.suggest } : {}) };
  const filled = { guest_text: text(input.guest_text), ask_en: text(input.ask_en), tried: text(input.tried) };
  const esc = a.pending
    ? ctx.store.patch(a.pending.id, {
        ...Object.fromEntries(Object.entries(filled).filter(([, v]) => v)),
        fields: { ...a.pending.fields, ...req.fields } as Record<string, string | number | null>,
      })
    : ctx.store.open({
        type: req.type,
        priority: d.priority,
        dedupe_key: dedupeKey(req),
        booking_code: code,
        guest_lang: a.lang,
        ...filled,
        fields: req.fields as Record<string, string | number | null>,
        decision: memo,
        fast_clock: judge && ctx.nod.judge.fast_clock,
      });
  const phone = text(input.phone);
  if (phone) ctx.phones.set(esc.id, phone);

  const primary = judge ? undefined : ctx.managers.primary;
  const { card, link } = cardFor(ctx, esc, primary?.id ?? CHAT);
  const sent = ctx.sla.send(esc.id, card);

  if (sent.state === "incomplete") {
    // H3: no card with an empty slot. The agent is asked for the missing detail; its next call fills this escalation.
    const missing = sent.missing.map((slot) => SLOT_PARAM[slot] ?? slot);
    const reply = fill(a.t.hint.needs_info, { field: missing.join(", ").replace(/_/g, " ") });
    return ok({ result: "needs_info", escalation_id: esc.id, state: sent.state, missing, handover: !judge && d.assign_human_now, reply });
  }

  const nobody = !judge && !primary;
  if (nobody) ctx.log.append({ kind: "kipps.handover", booking_code: code, ref: esc.id, data: { reason: "no_manager", step: FIRST } });
  const guestStep = ladderFor(d.priority, ctx.nod.sla).find((s) => s.action === "update_guest");
  const said = judge && d.assign_human_now ? judgeStays(ctx, d.hint === "safety", a.t) : a.reply({ etaMin: guestStep?.at_min, escalationId: esc.id });
  // Judge mode: the judge plays the duty manager, so the reply itself carries the decision link. A second function call for the
  // link (manager_cards) is not needed; Kipps failed to deliver it in three live tries (D78).
  const body = {
    result: d.hint,
    escalation_id: esc.id,
    priority: d.priority,
    reason: d.reason,
    clause: d.clause.text,
    offers: d.offers,
    state: sent.state,
    eta_min: guestStep?.at_min ?? null,
    handover: !judge && (d.assign_human_now || nobody),
    ...(judge ? { decision_link: link } : {}),
    // ...and decide_reply.code_line when it is set; it is empty since two live tries never reached decide_request (D114).
    reply: judge ? `${said}\n${decideLine(ctx, sent, link, a.t)} ${fill(ctx.nod.decide_reply.code_line, { code: judgeCode(ctx, sent) })}`.trimEnd() : said,
  };
  // The card first, then the guest's contact carries the open request (D-N17).
  const save = contactsOn(ctx, ctx.phones.get(esc.id));
  const later = primary || save ? async () => {
    if (primary) await deliverCard(ctx, sent, primary, FIRST);
    if (save) await syncContact(ctx, sent);
  } : undefined;
  return ok(body, later);
}

/** What a judge hears where a guest would be handed to a person: the chat stays with the agent. A safety word still gets the emergency lines first. */
function judgeStays(ctx: Ctx, safety: boolean, t: GuestLang): string {
  const { front_desk, national_line } = ctx.policy.property.emergency;
  return safety ? `${front_desk} · ${national_line}\n${t.judge.stays_here}` : t.judge.stays_here;
}

/** The judge's line with the decision link: how long there is to decide (when this ladder has an end), then the link. One line, because the agent sends it unchanged. */
function decideLine(ctx: Ctx, esc: Escalation, link: string, t: GuestLang): string {
  const ends = ladderFor(esc.priority, ctx.nod.sla).some((s) => s.action === "expire");
  const time = ends ? `${fill(t.judge.decide_within, { minutes: ctx.nod.judge.expire_real_min })} ` : "";
  return `${time}${fill(t.judge.decide_here, { link })}`;
}

const judgeCode = (ctx: Ctx, esc: Escalation) =>
  codeFor(esc, { secret: ctx.secret, digits: ctx.nod.decide_reply.code_digits, ttlMin: ctx.nod.links.ttl_min });

/** The answer to a repeated ask that is still open: in judge mode it shows the decision link again, so a lost link is no dead end (D121). */
export function judgeLink(ctx: Ctx, id: string, reply: string, t: GuestLang): { reply: string; decision_link?: string } {
  const esc = ctx.store.get(id);
  if (!esc || !isJudge(ctx, esc.booking_code) || !isDecidable(esc.state, esc.outcome)) return { reply };
  const { link } = cardFor(ctx, esc, CHAT);
  return { decision_link: link, reply: `${reply}\n${decideLine(ctx, esc, link, t)}` };
}
