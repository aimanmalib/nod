import { fill, textsFor } from "@/src/kipps/texts";
import { CHAT, cardFor, deliverCard, FIRST, isJudge, type CardMemo } from "@/src/kipps/cards";
import { contactsOn, syncContact } from "@/src/kipps/contacts";
import type { Ctx } from "@/src/kipps/desk";
import type { Escalation } from "@/src/escalation/store";

// Reopening a closed request (JG8, D34). A guest who answers No to «Is it working now?», or rates the request at or below
// reopen.csat_at_or_below, sends it back to a manager. The closed request stays closed (the state machine has no way back);
// a NEW request opens with the same type and guest one step up unless already P1/P0 (reopen.priority: P3→P2, P2→P1; P1 and P0 stay), its card's «Tried» slot carries
// the first attempt and why it failed, and the guest's contact stage reads `reopened` while the manager is asked. One reopen
// per request: the new one's dedupe key is reopen:<first id>, and a second No or a second low score finds it and stops.

export type Cause = { kind: "fix_check" } | { kind: "csat"; score: number };

export type Reopened = { esc: Escalation; link: string | null; later: () => Promise<void> };

export const reopenKey = (id: string) => `reopen:${id}`;

/** What the first attempt did, in the card's English: the offer's guest text, else the outcome word. */
function firstAttempt(ctx: Ctx, first: Escalation): string {
  const en = textsFor(ctx.langs, "en", ctx.nod.kipps.template_lang_fallback).t;
  const offer = first.choice ? en.offer[first.choice] : undefined;
  return offer ? fill(offer, first.fields) : (first.outcome ?? first.state).replace(/_/g, " ");
}

/** Reopen `firstId` once. Null when it is not closed or was reopened already. */
export function reopen(ctx: Ctx, firstId: string, cause: Cause): Reopened | null {
  const first = ctx.store.get(firstId);
  if (!first || first.state !== "closed" || ctx.store.byKey(reopenKey(first.id))) return null;
  const r = ctx.nod.reopen;
  const why = fill(r.why[cause.kind], cause.kind === "csat" ? { score: cause.score } : {});
  const memo = first.decision as Partial<CardMemo>;
  // The offer that did not work is not suggested again: the manager chooses on the page.
  const decision = memo.suggest && memo.suggest === first.choice ? { ...memo, suggest: undefined } : memo;
  const esc = ctx.store.open({
    type: first.type,
    priority: r.priority[first.priority],
    dedupe_key: reopenKey(first.id),
    booking_code: first.booking_code,
    guest_lang: first.guest_lang,
    guest_text: first.guest_text,
    ask_en: first.ask_en,
    tried: fill(r.tried, { first: firstAttempt(ctx, first), why }),
    fields: { ...first.fields, reopened_from: first.id },
    decision,
    fast_clock: first.fast_clock,
  });
  ctx.log.append({ kind: "escalation.reopened", booking_code: esc.booking_code, ref: esc.id, data: { from: first.id, cause: cause.kind, priority: esc.priority } });
  const phone = ctx.phones.get(first.id);
  if (phone) ctx.phones.set(esc.id, phone);

  const judge = isJudge(ctx, esc.booking_code);
  const primary = judge ? undefined : ctx.managers.primary;
  const { card, link } = cardFor(ctx, esc, primary?.id ?? CHAT);
  const sent = ctx.sla.send(esc.id, card);
  if (!judge && !primary) ctx.log.append({ kind: "kipps.handover", booking_code: esc.booking_code, ref: esc.id, data: { reason: "no_manager", step: FIRST } });
  const save = contactsOn(ctx, ctx.phones.get(esc.id));
  return {
    esc: sent,
    link: judge ? link : null,
    later: async () => {
      if (primary && sent.state !== "incomplete") await deliverCard(ctx, sent, primary, FIRST);
      if (save) await syncContact(ctx, sent);
    },
  };
}
