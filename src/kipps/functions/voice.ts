import { decideAs, optionsFor, type Choice } from "@/src/escalation/decide";
import type { Escalation } from "@/src/escalation/store";
import { isJudge } from "../cards";
import type { Ctx } from "../desk";
import { fill } from "../texts";
import { BY_VOICE, webCall } from "../voice-web";
import { bad, ok, text, type Fn } from "./shape";

// voice_decision(escalation_id, decision, note): what the duty manager said on the Kipps voice call (PRD §3.2 G-v, J9). Served
// only while sla.voice_enabled is on, and only for a request whose voice step has fired (state "voice"), so the voice agent can
// decide nothing it was not called about. A browser call has no room name to read the id from: without an id the decision is
// taken only when exactly one request waits at the voice step. Judge-mode requests skip the voice step, so they never count.
// Once «Take the call» is on the decision page (kipps.voice.embed), anyone who reads that page's code can open the agent. Then
// only the code of a call started from a signed link counts, for some minutes, and the two ways above are closed (D142).
// The decision goes through the same transaction as the page /d/<token>.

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

/** A request the voice agent may decide: its voice step has fired and it is not a judge's own. */
const onCall = (ctx: Ctx, esc: Escalation) => esc.state === "voice" && !isJudge(ctx, esc.booking_code);

export const voiceDecision: Fn = (ctx, input) => {
  const replies = ctx.nod.kipps.voice.replies;
  if (!ctx.nod.sla.voice_enabled) return { status: 403, body: { ok: false, error: "gate_closed", detail: "the voice step is off (G-v)" } };
  const word = text(input.decision).toLowerCase().replace(/[\s-]+/g, "_");
  if (!word) return bad("missing_parameters", "decision is required");
  let id = text(input.escalation_id);
  let by = ctx.managers.primary?.id ?? "unknown";
  if (ctx.nod.kipps.voice.embed.enabled) {
    if (!id) return ok({ recorded: false, reason: "no_request", reply: replies.no_request });
    const call = webCall(ctx, id);
    if (!call) return ok({ recorded: false, reason: "not_on_call", reply: replies.no_request });
    ({ id, by } = call);
  } else if (!id) {
    const waiting = ctx.store.decidable().filter((e) => onCall(ctx, e));
    if (waiting.length === 0) return ok({ recorded: false, reason: "none_waiting", reply: replies.none_waiting });
    if (waiting.length > 1) return ok({ recorded: false, reason: "several_waiting", reply: fill(replies.several_waiting, { n: waiting.length }) });
    id = waiting[0].id;
  }
  const esc = ctx.store.get(id);
  if (!esc || !(ctx.nod.kipps.voice.embed.enabled || onCall(ctx, esc))) return ok({ recorded: false, reason: esc ? "not_on_call" : "not_found", reply: replies.closed });
  const choice = spokenChoice(ctx, id, word, text(input.reason));
  if (!choice) return { status: 400, body: { ok: false, error: "bad_decision", reply: replies.ask_again } };
  const r = decideAs(ctx, id, choice, `${BY_VOICE}${by}`);
  if (!r.ok) return ok({ recorded: false, reason: r.error, reply: r.error === "already_decided" ? replies.closed : replies.ask_again });
  const note = text(input.note);
  ctx.log.append({ kind: "voice.decision", booking_code: esc.booking_code, ref: id, data: { outcome: choice.outcome, note: Boolean(note) } });
  return ok({ recorded: true, outcome: choice.outcome, reply: fill(replies.recorded, { decision: word.replace(/_/g, " ") }) }, r.later);
};
