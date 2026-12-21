import { oneLine } from "@/src/escalation/card";
import { cardInput, isJudge } from "./cards";
import type { CallResult } from "./client";
import type { Ctx } from "./desk";
import type { Escalation } from "@/src/escalation/store";
import { fill } from "./texts";
import { routeTokens, WEB_CALL, type VoiceToken } from "@/src/config/voice-schema";

// The Kipps Voice Agent call to the duty manager (PRD §3.2 G-v, J9, JG11): the ladder's voice_call step phones the primary
// manager in state/managers.json through the route config/nod.json kipps.voice.route names. Three routes are kept because the
// published Kipps API schema lists no outbound-call path (evidence/spikes/S10-voice-routes.json): /speech/phone-call/ (official
// n8n node), /speech/outbound-sip-call/, and a Kipps workflow's webhook trigger whose voice-call node rings the contact. Each
// route is a path and a body template with {voicebot} {campaign} {to} {manager} {room} {ref} {script}; a token that is empty
// when the call is due = not configured, no call. The voice agent reads the decision card aloud (the card's slots, with "say
// approve, decline or take over" in place of the link) and reports what the manager said with voice_decision (./functions/voice.ts).
// With route "web_call" no call is placed at all: the request waits at the voice step for a browser call started in Kipps.
// The call is gated: with sla.voice_enabled false nothing is called. A call that fails never stops the ladder: the step is
// logged and the next step (expire) still comes due. Numbers stay out of the event log (D-N11).

export type VoiceOutcome =
  | { placed: true; result: CallResult }
  | { placed: false; reason: "disabled" | "judge_chat" | "no_manager" | "not_configured" | "card_incomplete" | "web_call" };

/** The words the voice agent reads to one manager: the card's slots without the link. Null when a slot is empty (H3). */
export function voiceScript(ctx: Ctx, esc: Escalation, managerName: string): string | null {
  const slots = Object.entries(cardInput(ctx, esc, ""))
    .filter(([k]) => k !== "link")
    .map(([k, v]) => [k, oneLine(v)] as const);
  if (slots.some(([, v]) => !v)) return null;
  return fill(ctx.nod.kipps.voice.script, { ...Object.fromEntries(slots), manager: managerName });
}

type Vars = Record<VoiceToken, string>;

/** Fill a body template: every string value gets its {tokens}; keys, numbers and nesting are kept. */
function fillJson(v: unknown, vars: Vars): unknown {
  if (typeof v === "string") return fill(v, vars);
  if (Array.isArray(v)) return v.map((x) => fillJson(x, vars));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillJson(x, vars)]));
  return v;
}

/** The words a call fills in. */
function callVars(ctx: Ctx, esc: Escalation, to: string, manager: string, script: string): Vars {
  const v = ctx.nod.kipps.voice;
  return { voicebot: v.voicebot_id, campaign: v.campaign_id, to, manager, room: v.room.replace("{id}", esc.id), ref: esc.id, script };
}

/** The path and request body for one call on the configured route. */
export function callRequest(ctx: Ctx, esc: Escalation, to: string, script: string, manager = "") {
  const v = ctx.nod.kipps.voice;
  const r = v.routes[v.route];
  const vars = callVars(ctx, esc, to, manager, script);
  return { route: v.route, path: fill(r.path, vars), body: fillJson(r.body, vars) as Record<string, unknown>, tokens: routeTokens(r), vars };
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
  if (ctx.nod.kipps.voice.route === WEB_CALL) {
    ctx.log.append({ kind: "voice.waiting_web_call", ...base, data: { manager: m.id, route: WEB_CALL } });
    return { placed: false, reason: "web_call" };
  }
  const probe = callRequest(ctx, esc, m.phone, "-", m.name);
  if (probe.tokens.some((t) => !probe.vars[t])) return skip("not_configured");
  const script = voiceScript(ctx, esc, m.name);
  if (!script) return skip("card_incomplete");
  const call = callRequest(ctx, esc, m.phone, script, m.name);
  let result: CallResult;
  try {
    result = await ctx.client.request("POST", call.path, ctx.nod.kipps.voice.credit_use, call.body);
  } catch {
    result = { ok: false, reason: "unavailable", attempts: 1 };
  }
  const words = script.split(/\s+/).length;
  ctx.log.append(
    result.ok
      ? { kind: "voice.call_placed", ...base, data: { manager: m.id, route: call.route, words, script_sent: call.tokens.includes("script") } }
      : { kind: "voice.call_failed", ...base, data: { manager: m.id, route: call.route, reason: result.reason, status: result.status ?? null } },
  );
  return { placed: true, result };
}
