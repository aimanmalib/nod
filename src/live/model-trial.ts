import type { FunctionCall } from "./calls";
import type { VoiceNotePlan } from "./voice-note";

// A trial of another model on the live agent (docs/LIVE-RUN.md, "Model trial"). The model answers every chat, a judge's too, so
// it stays only when the voice note was understood AND the regression messages still call the server. The tester writes a sheet
// (times, reply kinds, the limit they read); the function calls come from the server. Default: go back to the model it ran on before.

export const REPLIES = ["answer", "question", "error", "false_approval", "platform", "none"] as const;
export type Reply = (typeof REPLIES)[number];
export type TrialMessage = { id: string; lang: string; text: string; expect_fn: string[]; expect_result?: string };
export type TrialPlan = { models: string[]; min_daily_requests: number; note_until_time: string; ok_replies: Reply[]; messages: TrialMessage[] };

export type TrialSheet = {
  /** `used` = the chat has older answers in its history, which the agent may repeat (D123). */
  chat: "clean" | "used";
  model: string | null;
  /** `managed` = Kipps runs the model and bills credits, so there is no free daily limit to read; `own` = an own key without billing. */
  key: "own" | "managed";
  daily_requests: number | null;
  billing_asked: boolean;
  note: { at: string; transcript: string | null; reply: Reply } | null;
  messages: { id: string; at: string; reply: Reply }[];
  ended_at: string;
  /** What the agent runs on after the session; filled in last. */
  left_on: "trial" | "before" | null;
};

const KEYS = ["chat", "model", "key", "daily_requests", "billing_asked", "note", "messages", "ended_at", "left_on"];
const isTime = (v: unknown): v is string => typeof v === "string" && /([zZ]|[+-]\d\d:?\d\d)$/.test(v) && !Number.isNaN(Date.parse(v));
const isReply = (v: unknown) => REPLIES.includes(v as Reply);

/** Problems of a sheet. Unknown keys are refused, so an API key or a phone number cannot travel into the evidence. */
export function checkSheet(raw: unknown, plan: TrialPlan): string[] {
  const s = (raw ?? {}) as Partial<TrialSheet>;
  const out = Object.keys(s).filter((k) => !KEYS.includes(k)).map((k) => `unknown key ${k}`);
  if (s.chat !== "clean" && s.chat !== "used") out.push("chat must be clean or used");
  if (s.model !== null && !(typeof s.model === "string" && /^[a-z0-9.-]{3,40}$/.test(s.model) && !/^\d+$/.test(s.model))) out.push("model must be a model id or null");
  if (s.key !== "own" && s.key !== "managed") out.push("key must be own or managed");
  if (s.daily_requests !== null && !(Number.isInteger(s.daily_requests) && s.daily_requests! >= 0)) out.push("daily_requests must be a whole number or null");
  if (typeof s.billing_asked !== "boolean") out.push("billing_asked must be true or false");
  if (!isTime(s.ended_at)) out.push("ended_at must be an ISO time with a zone");
  if (s.left_on !== null && s.left_on !== "trial" && s.left_on !== "before") out.push("left_on must be trial, before or null");
  if (s.note !== null) {
    if (!isTime(s.note?.at) || !isReply(s.note?.reply)) out.push("note needs at and reply, or must be null");
    const t = s.note?.transcript;
    if (t !== null && typeof t !== "string") out.push("note.transcript must be text or null");
    else if (t && /https?:\/\/|\d(?:[\s-]?\d){7,}/i.test(t)) out.push("note.transcript: links and phone numbers must be left out");
  }
  if (!Array.isArray(s.messages)) return [...out, "messages must be a list"];
  const order = plan.messages.map((m) => m.id);
  const at = s.messages.map((m) => order.indexOf(m?.id));
  s.messages.forEach((m, i) => {
    if (at[i] < 0) out.push(`message ${i + 1}: unknown id`);
    if (!isTime(m?.at) || !isReply(m?.reply)) out.push(`message ${i + 1}: needs at and reply`);
  });
  if (at.some((n, i) => i > 0 && n <= at[i - 1])) out.push("messages must follow the planned order, each once");
  const times = [s.note?.at, ...s.messages.map((m) => m?.at), s.ended_at].filter(isTime).map((t) => Date.parse(t));
  if (times.some((t, i) => i > 0 && t <= times[i - 1])) out.push("times must rise: the note, the messages, ended_at");
  return out;
}

export type OpenedRequest = { created_at: string; until_time: string | null };
type Input = { plan: TrialPlan; notePlan: VoiceNotePlan; sheet: TrialSheet; calls: FunctionCall[]; opened: OpenedRequest[]; slackS: number; /** Share of the spoken words found in the transcript (`overlap`, ./voice-note.ts). */ heard: number };

/** Scores a checked sheet against the server's rows. `keep` is true only when `reasons` is empty. */
export function scoreTrial({ plan, notePlan, sheet, calls, opened, slackS, heard }: Input) {
  const starts = [...(sheet.note ? [sheet.note.at] : []), ...sheet.messages.map((m) => m.at)].map((t) => Date.parse(t) - slackS * 1000);
  const within = (at: string, from: string) => {
    const start = Date.parse(from) - slackS * 1000;
    const stop = starts.find((t) => t > start) ?? Date.parse(sheet.ended_at);
    return Date.parse(at) >= start && Date.parse(at) < stop;
  };
  const reasons: string[] = [];
  if (!sheet.model || !plan.models.includes(sheet.model)) reasons.push("no planned model was offered");
  if (sheet.billing_asked) reasons.push("billing was asked for");
  if (sheet.key === "own" && (sheet.daily_requests ?? 0) < plan.min_daily_requests) reasons.push(`the free daily limit read is below ${plan.min_daily_requests}`);

  const n = sheet.note;
  const noteCalls = n ? calls.filter((c) => within(c.at, n.at)).map((c) => c.fn) : [];
  // The note counts only when it opened the right request: the hour in it was only spoken. A transcript alone is reported, not enough.
  const by = n && opened.some((o) => within(o.created_at, n.at) && o.until_time === plan.note_until_time) ? "request" : null;
  const understood = by !== null && noteCalls.includes(notePlan.expect_fn) && plan.ok_replies.includes(n!.reply);
  if (!understood) reasons.push("the voice note was not understood");

  const messages = plan.messages.map((m) => {
    const sent = sheet.messages.find((x) => x.id === m.id);
    const got = sent ? calls.filter((c) => within(c.at, sent.at)) : [];
    const correct = got.some((c) => m.expect_fn.includes(c.fn) && (!m.expect_result || c.result === m.expect_result));
    const ok = Boolean(sent) && correct && plan.ok_replies.includes(sent!.reply);
    if (!ok) reasons.push(sent ? `${m.id} failed` : `${m.id} was not sent`);
    return { id: m.id, lang: m.lang, expect_fn: m.expect_fn, sent: Boolean(sent), called: got.map((c) => c.fn), correct, reply: sent?.reply ?? null, ok };
  });
  return {
    voice_note: { sent: Boolean(n), called: noteCalls, transcript_overlap: heard, understood_by: by, reply: n?.reply ?? null, understood },
    messages,
    messages_ok: messages.filter((m) => m.ok).length,
    keep: reasons.length === 0,
    reasons,
  };
}

/** The word `understood` is in the file name only when the trial passed and the agent was left on the model that did it. */
export const trialFile = (day: string, keep: boolean) => `evidence/live/voice-note-${day}-${keep ? "understood" : "model-trial"}.json`;
