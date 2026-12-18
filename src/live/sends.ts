import type { ChatLine } from "./conversation";
import type { LivePlan } from "./score";

// The send log of a live run (D50): the guest side writes down the UTC time it sent each planned message, by id. Kipps returns only
// the last 10 messages of a WhatsApp conversation, so without this log the reader cannot see most of a 20-message run. The log
// holds ids and times only (no text, no number), so it is kept next to the result as evidence/live/<YYYYMMDD>-sends.json.

export type Send = { id: string; at: string };

/** Ids a send log may name: the planned messages and the voice note (it ends the window of the message before it). */
const knownIds = (plan: LivePlan & { voice_note?: { id: string } }) =>
  new Set([...plan.messages.map((m) => m.id), ...(plan.voice_note ? [plan.voice_note.id] : [])]);

/** Parse and check a send log: `{ sends: [{ id, at }] }` or a bare array. Throws with every problem named. */
export function parseSends(raw: unknown, plan: LivePlan & { voice_note?: { id: string } }): Send[] {
  const list = Array.isArray(raw) ? raw : (raw as { sends?: unknown })?.sends;
  if (!Array.isArray(list)) throw new Error("send log: expected { sends: [{ id, at }] }");
  const ids = knownIds(plan);
  const problems: string[] = [];
  const sends: Send[] = [];
  list.forEach((row, k) => {
    const { id, at } = (row ?? {}) as { id?: unknown; at?: unknown };
    const t = typeof at === "string" && /[zZ]|[+-]\d\d:?\d\d$/.test(at) ? new Date(at) : null;
    if (typeof id !== "string" || !ids.has(id)) problems.push(`row ${k + 1}: unknown id ${JSON.stringify(id)}`);
    else if (!t || Number.isNaN(t.getTime())) problems.push(`row ${k + 1} (${id}): "at" must be an ISO time with a zone`);
    else sends.push({ id, at: t.toISOString() });
  });
  if (new Set(sends.map((s) => s.id)).size !== sends.length) problems.push("an id is sent twice");
  for (let k = 1; k < sends.length; k++)
    if (sends[k].at <= sends[k - 1].at) problems.push(`${sends[k].id} is not later than ${sends[k - 1].id}`);
  if (problems.length) throw new Error(`send log: ${problems.join("; ")}`);
  return sends;
}

/**
 * The run as chat lines when a send log exists: each guest line is the logged send (with the planned text, so scoreRun matches it by
 * order), and the agent lines are whatever Kipps still returns (only used for first reply times). Guest lines from Kipps are dropped:
 * the log is the complete record of what was sent and when.
 */
export function linesFromSends(plan: LivePlan & { voice_note?: { id: string; text: string } }, sends: Send[], kipps: ChatLine[]): ChatLine[] {
  const text = new Map(plan.messages.map((m) => [m.id, m.text]));
  if (plan.voice_note) text.set(plan.voice_note.id, `[voice note ${plan.voice_note.id}]`);
  const guest = sends.map((s): ChatLine => ({ from: "guest", text: text.get(s.id) ?? "", at: s.at }));
  return [...guest, ...kipps.filter((l) => l.from === "agent")].sort((a, b) => a.at.localeCompare(b.at));
}

/** Ids a guest-side time log may carry: the planned messages (lr-NN) and the voice note (vn-NN). */
const LOG_ID = /^(lr|vn)-\d\d$/;

/**
 * The send log from the guest side's time log (LK1 of the second live run): lines `<ISO> <id> <verb> …`. Only `hantar` (sent) lines
 * count — a `balas` line is a reply time, not a send time. The FIRST send of each id at or after `since` wins (a resend keeps the
 * original time); lines without a zoned ISO time, other ids or other verbs are ignored. Sorted by time; check with parseSends.
 */
export function sendsFromLog(text: string, since?: string): Send[] {
  const from = since ? Date.parse(since) : Number.NEGATIVE_INFINITY;
  if (Number.isNaN(from)) throw new Error(`--since ${JSON.stringify(since)} is not a time`);
  const first = new Map<string, number>();
  for (const line of text.split(/\r?\n/)) {
    const [at, id, verb] = line.trim().split(/\s+/);
    if (!id || !LOG_ID.test(id) || verb !== "hantar" || !/[zZ]|[+-]\d\d:?\d\d$/.test(at ?? "")) continue;
    const t = Date.parse(at);
    if (Number.isNaN(t) || t < from || first.has(id)) continue;
    first.set(id, t);
  }
  return [...first].sort((a, b) => a[1] - b[1]).map(([id, t]) => ({ id, at: new Date(t).toISOString() }));
}
