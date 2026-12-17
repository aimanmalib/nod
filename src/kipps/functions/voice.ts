import { decideAs, optionsFor, type Choice } from "@/src/escalation/decide";
import type { Ctx } from "../desk";
import { fill } from "../texts";
import { bad, ok, text, type Fn } from "./shape";

// voice_decision(escalation_id, decision, note): what the duty manager said on the Kipps voice call (PRD §3.2 G-v, J9). Served
// only while sla.voice_enabled is on, and only for a request whose voice step has fired (state "voice"), so the voice agent can
// decide nothing it was not called about. The decision goes through the same transaction as the page /d/<token>.

/** The manager's spoken word → a choice the page could also make. Decline takes the reason named, else the type's first. */
export function spokenChoice(ctx: Ctx, id: string, word: string, reason: string): Choice | null {
  const outcome = ctx.nod.kipps.voice.decisions[word];
  if (outcome === "approved" || outcome === "taken_over") return { outcome };
  if (outcome !== "declined") return null;
  const esc = ctx.store.get(id);
  const reasons = esc ? optionsFor(ctx, esc).reasons : [];
  const pick = reasons.includes(reason) ? reason : reasons[0];
  return pick ? { outcome: "declined", reason: pick } : null;
}

export const voiceDecision: Fn = (ctx, input) => {
  const replies = ctx.nod.kipps.voice.replies;
  if (!ctx.nod.sla.voice_enabled) return { status: 403, body: { ok: false, error: "gate_closed", detail: "the voice step is off (G-v)" } };
  const id = text(input.escalation_id);
  const word = text(input.decision).toLowerCase().replace(/[\s-]+/g, "_");
  if (!id || !word) return bad("missing_parameters", "escalation_id and decision are required");
  const esc = ctx.store.get(id);
  if (!esc || esc.state !== "voice") return ok({ recorded: false, reason: esc ? "not_on_call" : "not_found", reply: replies.closed });
  const choice = spokenChoice(ctx, id, word, text(input.reason));
  if (!choice) return { status: 400, body: { ok: false, error: "bad_decision", reply: replies.ask_again } };
  const m = ctx.managers.primary;
  const r = decideAs(ctx, id, choice, `voice:${m?.id ?? "unknown"}`);
  if (!r.ok) return ok({ recorded: false, reason: r.error, reply: r.error === "already_decided" ? replies.closed : replies.ask_again });
  const note = text(input.note);
  ctx.log.append({ kind: "voice.decision", booking_code: esc.booking_code, ref: id, data: { outcome: choice.outcome, note: Boolean(note) } });
  return ok({ recorded: true, outcome: choice.outcome, reply: fill(replies.recorded, { decision: word.replace(/_/g, " ") }) }, r.later);
};
