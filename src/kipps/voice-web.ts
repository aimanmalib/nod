import type { EmbedToken } from "@/src/config/voice-schema";
import { optionsFor } from "@/src/escalation/decide";
import { verifyLink } from "@/src/escalation/links";
import { isDecidable } from "@/src/escalation/machine";
import type { Escalation } from "@/src/escalation/store";
import { newId } from "@/src/ids";
import { agentLine, cardInput } from "./cards";
import type { Ctx } from "./desk";
import { fill } from "./texts";

// «Take the call» on the decision page (T5, D142): the manager opens Kipps' web frame of the voice agent, which reads the
// request out and reports the answer with voice_decision (./functions/voice.ts). Only a signed link starts a call. Each call
// gets a one-time code, and that code, not the request's id, is what the voice agent passes back: ids are on the public board.
// The event log is the memory (voice.web_started), so a restart forgets neither a running call nor the daily count.

const STARTED = "voice.web_started";
const DAY_MS = 24 * 60 * 60_000;

/** How `decided_by` marks a spoken decision: this, then the manager's id or "chat". */
export const BY_VOICE = "voice:";

const count = (ctx: Ctx, since: string) =>
  (ctx.db.prepare("SELECT COUNT(*) AS n FROM events WHERE kind = ? AND at > ?").get(STARTED, since) as { n: number }).n;

/** May the page show the button? An open request with a suggestion to approve, its first call, inside both limits and the credit floor. */
export function callOffered(ctx: Ctx, esc: Escalation): boolean {
  const { embed, credit_use } = ctx.nod.kipps.voice;
  if (!embed.enabled || !ctx.nod.sla.voice_enabled || !isDecidable(esc.state, esc.outcome) || !optionsFor(ctx, esc).suggest) return false;
  if (ctx.db.prepare("SELECT 1 FROM events WHERE kind = ? AND ref = ? LIMIT 1").get(STARTED, esc.id)) return false;
  if (count(ctx, "") >= embed.max_total || count(ctx, new Date(ctx.now().getTime() - DAY_MS).toISOString()) >= embed.max_per_day) return false;
  return ctx.guard.allow(credit_use).ok;
}

/** What the agent reads as the request: the desk's English line, or the kind and the suggestion when that line is the guest's own text. */
export function spokenAsk(ctx: Ctx, esc: Escalation): string {
  const line = agentLine(esc, ctx.nod.kipps.voice.embed.ask_chars);
  return line || `${esc.type.replace(/_/g, " ")}, suggested answer: ${cardInput(ctx, esc, "").suggested}`;
}

/** Start the call for the request behind a signed link. Returns the frame's address, or null when no call may start. */
export function startWebCall(ctx: Ctx, token: string): string | null {
  const check = verifyLink(token, { secret: ctx.secret, now: ctx.now() });
  const esc = check.ok ? ctx.store.get(check.claims.e) : undefined;
  if (!check.ok || !esc || !callOffered(ctx, esc)) return null;
  const { embed, voicebot_id } = ctx.nod.kipps.voice;
  const call = newId("call");
  const vars: Record<EmbedToken, string> = {
    voicebot: voicebot_id,
    room: cardInput(ctx, esc, "").room || ctx.nod.card.unknown_room,
    ask: spokenAsk(ctx, esc),
    call,
    desk: process.env.NOD_WA_NUMBER ?? "",
  };
  const url = new URL(fill(embed.url, vars));
  for (const [k, v] of Object.entries(embed.params)) {
    const value = fill(v, vars);
    if (value) url.searchParams.set(k, value);
  }
  ctx.log.append({ kind: STARTED, booking_code: esc.booking_code, ref: esc.id, data: { call, by: check.claims.m } });
  return url.toString();
}

/** The request a call code stands for and who started it, while the call may still decide. Null = unknown code or too late. */
export function webCall(ctx: Ctx, call: string): { id: string; by: string } | null {
  const since = new Date(ctx.now().getTime() - ctx.nod.kipps.voice.embed.on_call_min * 60_000).toISOString();
  const row = ctx.db
    .prepare("SELECT ref, json_extract(data, '$.by') AS by FROM events WHERE kind = ? AND at > ? AND json_extract(data, '$.call') = ? LIMIT 1")
    .get(STARTED, since, call) as { ref: string; by: string } | undefined;
  return row ? { id: row.ref, by: row.by } : null;
}
