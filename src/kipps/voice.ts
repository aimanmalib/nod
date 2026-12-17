import { oneLine } from "@/src/escalation/card";
import { cardInput, isJudge } from "./cards";
import type { CallResult } from "./client";
import type { Ctx } from "./desk";
import type { Escalation } from "@/src/escalation/store";
import { fill } from "./texts";

// The Kipps Voice Agent call to the duty manager (PRD §3.2 G-v, J9): the ladder's voice_call step phones the primary manager in
// state/managers.json through POST /speech/phone-call/ (body keys from the official n8n-nodes-kipps node, config/nod.json
// kipps.voice). The voice agent reads the decision card aloud (the card's slots, with "say approve, decline or take over" in
// place of the link) and reports what the manager said with the voice_decision function (./functions/voice.ts).
// The call is gated: with sla.voice_enabled false nothing is called. A call that fails never stops the ladder: the step is
// logged and the next step (expire) still comes due. Numbers stay out of the event log (D-N11).

export type VoiceOutcome =
  | { placed: true; result: CallResult }
  | { placed: false; reason: "disabled" | "judge_chat" | "no_manager" | "not_configured" | "card_incomplete" };

/** The words the voice agent reads to one manager: the card's slots without the link. Null when a slot is empty (H3). */
export function voiceScript(ctx: Ctx, esc: Escalation, managerName: string): string | null {
  const slots = Object.entries(cardInput(ctx, esc, ""))
    .filter(([k]) => k !== "link")
    .map(([k, v]) => [k, oneLine(v)] as const);
  if (slots.some(([, v]) => !v)) return null;
  return fill(ctx.nod.kipps.voice.script, { ...Object.fromEntries(slots), manager: managerName });
}

/** The request body for one call. The script is sent only under a key config names (none is measured yet). */
export function callBody(ctx: Ctx, esc: Escalation, to: string, script: string): Record<string, string> {
  const v = ctx.nod.kipps.voice;
  const body: Record<string, string> = {
    ...v.fixed,
    [v.body.voicebot]: v.voicebot_id,
    [v.body.to]: to,
    [v.body.room]: v.room.replace("{id}", esc.id),
  };
  if (v.body.script) body[v.body.script] = script;
  return body;
}

/** Place the voice call for one escalation. Never throws; every outcome is one event. */
export async function placeCall(ctx: Ctx, esc: Escalation): Promise<VoiceOutcome> {
  const base = { booking_code: esc.booking_code, ref: esc.id };
  const skip = (reason: Extract<VoiceOutcome, { placed: false }>["reason"]): VoiceOutcome => {
    ctx.log.append({ kind: "voice.call_skipped", ...base, data: { reason } });
    return { placed: false, reason };
  };
  if (!ctx.nod.sla.voice_enabled) return { placed: false, reason: "disabled" };
  // The judge plays the manager in the chat: no call to a real manager's phone (as with cards, D-N13).
  if (isJudge(ctx, esc.booking_code)) return skip("judge_chat");
  const m = ctx.managers.primary;
  if (!m) return skip("no_manager");
  const v = ctx.nod.kipps.voice;
  if (!v.voicebot_id) return skip("not_configured");
  const script = voiceScript(ctx, esc, m.name);
  if (!script) return skip("card_incomplete");
  let result: CallResult;
  try {
    result = await ctx.client.request("POST", v.path, v.credit_use, callBody(ctx, esc, m.phone, script));
  } catch {
    result = { ok: false, reason: "unavailable", attempts: 1 };
  }
  const words = script.split(/\s+/).length;
  ctx.log.append(
    result.ok
      ? { kind: "voice.call_placed", ...base, data: { manager: m.id, words, script_sent: Boolean(v.body.script) } }
      : { kind: "voice.call_failed", ...base, data: { manager: m.id, reason: result.reason, status: result.status ?? null } },
  );
  return { placed: true, result };
}
