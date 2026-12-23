import { scheduleCsat } from "@/src/csat/runner";
import { scheduleFixCheck } from "@/src/fixcheck/runner";
import { tx } from "@/src/db/open";
import type { Ctx } from "@/src/kipps/desk";
import { syncContact } from "@/src/kipps/contacts";
import { tellDecision } from "@/src/kipps/guest-notice";
import { answerQuestion } from "@/src/learn/teach";
import { isPmsError } from "@/src/pms/port";
import { isPaymentError } from "@/src/payment/port";
import { possibleOffers } from "@/src/policy/offers";
import { applyOffer } from "./execute";
import { consumeLink, verifyLink, type Claims } from "./links";
import { isDecidable } from "./machine";
import { spendCode } from "./reply-code";
import type { Escalation } from "./store";

// A manager's decision from the page /d/<token> (PRD §5.4, §5.5 steps 6–7, D-N02). The page only reads; this is the one
// place a decision is written. In one transaction: the link is used up, the decision recorded, the offer done in the mock
// property system, and the request closed. Anything refused on the way (a used link, no free room) rolls all of it back,
// so a link is never spent on a decision that did not happen. The guest's update (nod_request_notice_<lang>) goes out after
// the page has answered (`later`), like every other Kipps send.

export type Choice =
  | { outcome: "approved" }
  | { outcome: "changed"; offer: string }
  | { outcome: "declined"; reason: string }
  | { outcome: "taken_over" }
  | { outcome: "answered"; answer_en: string; save: boolean };

export type DecideError =
  | "malformed"
  | "bad_signature"
  | "expired"
  | "used"
  | "not_found"
  | "already_decided"
  | "bad_choice"
  | "empty_answer"
  | "no_room"
  | "not_possible";

export type Decided = { ok: true; esc: Escalation; later: () => Promise<void> } | { ok: false; error: DecideError };

/** The answers a manager may give on one request, from config/escalation.json. */
export type Options = {
  /** The suggested offer that Approve carries out; null when there is none (Approve is then not offered). */
  suggest: string | null;
  /** Counter-offers for Change: the type's offers except the suggestion. */
  offers: string[];
  reasons: string[];
  /** A new question: the manager writes the answer instead of choosing an offer. */
  answer: boolean;
};

export function optionsFor(ctx: Ctx, esc: Escalation): Options {
  const type = ctx.policy.escalation.types[esc.type as keyof typeof ctx.policy.escalation.types];
  const booking = esc.booking_code ? ctx.pms.booking(esc.booking_code) : undefined;
  const offers = possibleOffers(type?.offers ?? [], esc.fields, ctx.policy, booking);
  const memo = esc.decision as { suggest?: string };
  const suggest = memo.suggest && offers.includes(memo.suggest) ? memo.suggest : null;
  return { suggest, offers: offers.filter((o) => o !== suggest), reasons: type?.decline_reasons ?? [], answer: esc.type === "unknown_question" };
}

function allowed(o: Options, c: Choice): boolean {
  switch (c.outcome) {
    case "approved":
      return Boolean(o.suggest);
    case "changed":
      return o.offers.includes(c.offer);
    case "declined":
      return o.reasons.includes(c.reason);
    case "taken_over":
      return true;
    case "answered":
      return o.answer;
  }
}

/** Thrown inside the transaction to roll it back with a reason the page can show. */
class Refused extends Error {
  constructor(readonly reason: DecideError) {
    super(reason);
  }
}

/** Who decided, as stored: the manager id the link was signed for (or "chat" in judge mode). */
const who = (c: Claims) => c.m;

export function decideByLink(ctx: Ctx, token: string, choice: Choice): Decided {
  const now = ctx.now();
  const check = verifyLink(token, { secret: ctx.secret, now });
  if (!check.ok) return { ok: false, error: check.reason };
  return decideAs(ctx, check.claims.e, choice, who(check.claims), () => {
    const used = consumeLink(ctx.db, token, { secret: ctx.secret, now });
    if (!used.ok) throw new Refused(used.reason);
  });
}

/** A decision from a reply «approve <code>» (Q3, D100): the caller checked the sender and the code; the code is spent here. */
export function decideByCode(ctx: Ctx, id: string, choice: Choice, by: string): Decided {
  return decideAs(ctx, id, choice, by, () => {
    if (!spendCode(ctx.db, id, by, ctx.now())) throw new Refused("used");
  });
}

/**
 * Decide one request as `by` (a manager id, "chat", or "voice:<manager id>" from the voice call). `claim` runs first inside the
 * transaction (the link is used up there); a refusal rolls everything back.
 */
export function decideAs(ctx: Ctx, id: string, choice: Choice, by: string, claim: () => void = () => {}): Decided {
  const esc = ctx.store.get(id);
  if (!esc) return { ok: false, error: "not_found" };
  if (!isDecidable(esc.state, esc.outcome)) return { ok: false, error: "already_decided" };
  if (!allowed(optionsFor(ctx, esc), choice)) return { ok: false, error: "bad_choice" };
  if (choice.outcome === "answered" && !choice.answer_en.trim()) return { ok: false, error: "empty_answer" };

  let later: (() => Promise<void>) | undefined;
  try {
    tx(ctx.db, () => {
      claim();
      later = record(ctx, esc, choice, by);
      // Every decision closes the request; the follow-up questions are scheduled with the close, or rolled back with it:
      // CSAT always, the fix check when the decision moved the guest or sent a repair (D34).
      const closed = ctx.store.get(esc.id)!;
      scheduleCsat(ctx, closed);
      scheduleFixCheck(ctx, closed);
    });
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.reason };
    if (isPmsError(e)) return { ok: false, error: e.code === "no_room" || e.code === "room_taken" || e.code === "room_not_ready" ? "no_room" : "not_possible" };
    if (isPaymentError(e)) return { ok: false, error: "not_possible" };
    throw e;
  }
  const decided = ctx.store.get(esc.id)!;
  const tell = later ?? (async () => undefined);
  // The guest hears first; then the guest's contact in Kipps carries the result (D-N15).
  return { ok: true, esc: decided, later: async () => { await tell(); await syncContact(ctx, decided); } };
}

/** Decide, carry out and close one request. Runs inside the caller's transaction; returns the guest's update. */
function record(ctx: Ctx, esc: Escalation, c: Choice, by: string): () => Promise<void> {
  if (c.outcome === "answered") {
    const r = answerQuestion(ctx, esc.id, { answer_en: c.answer_en, by, save: c.save });
    if (!r.ok) throw new Refused(r.error === "empty_answer" ? "empty_answer" : "not_possible");
    // answerQuestion keeps the answer on the request: the page shows it read-only, check_status reads it to the guest.
    return r.later;
  }
  if (c.outcome === "taken_over") {
    ctx.store.decide(esc.id, { outcome: "taken_over", by });
    // check_status now answers handover: true, and the agent hands the chat to a person.
    ctx.log.append({ kind: "desk.taken_over", booking_code: esc.booking_code, ref: esc.id, data: { by } });
    ctx.store.move(esc.id, "closed");
  } else if (c.outcome === "declined") {
    ctx.store.decide(esc.id, { outcome: "declined", by, choice: c.reason });
    ctx.store.move(esc.id, "closed");
  } else {
    const offer = c.outcome === "approved" ? optionsFor(ctx, esc).suggest! : c.offer;
    ctx.store.decide(esc.id, { outcome: c.outcome, by, choice: offer });
    const done = applyOffer(ctx, esc, offer);
    ctx.store.move(esc.id, "executed", {}, { offer, ...done });
    ctx.store.move(esc.id, "closed");
  }
  const closed = ctx.store.get(esc.id)!;
  return () => tellDecision(ctx, closed, `decided_${c.outcome}`);
}
