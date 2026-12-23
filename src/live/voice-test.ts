import type { CallRow, EventRow, Timeline } from "./escalation";

// One spoken decision to the Kipps voice agent, tested in the browser (docs/LIVE-RUN.md, "Voice test"; route web_call, D117).
// Kipps places no call here: a request is opened on the live server, waits until its voice step, and the test page of the agent
// is given a recorded line. Two questions: when may the call run, and did the spoken word decide exactly that request?

type Ladder = { at_min: number; action: string }[];

/** The call must fall between the voice step and the expiry, `marginMin` inside both. Null when the ladder has no voice step. */
export function callWindow(sentAt: string, ladder: Ladder, marginMin: number): { voice_step: string; call_from: string; end_by: string | null } | null {
  const voice = ladder.find((s) => s.action === "voice_call");
  if (!voice) return null;
  const expire = ladder.find((s) => s.action === "expire");
  const iso = (min: number) => new Date(Date.parse(sentAt) + min * 60_000).toISOString();
  return { voice_step: iso(voice.at_min), call_from: iso(voice.at_min + marginMin), end_by: expire ? iso(expire.at_min - marginMin) : null };
}

export type TranscriptLine = { who: "agent" | "manager"; text: string };

/** The transcript as copied from the dashboard: two known speakers, no phone number and no link. Returns the problems. */
export function checkTranscript(lines: unknown): string[] {
  if (!Array.isArray(lines) || !lines.length) return ["the transcript must be a list of lines"];
  return lines.flatMap((l: Partial<TranscriptLine>, i) => {
    const at = `line ${i + 1}`;
    if (l?.who !== "agent" && l?.who !== "manager") return [`${at}: who must be agent or manager`];
    if (typeof l.text !== "string" || !l.text.trim()) return [`${at}: text is empty`];
    if (/https?:\/\//i.test(l.text)) return [`${at}: a link must be left out`];
    if (/\d(?:[\s-]?\d){7,}/.test(l.text)) return [`${at}: a phone number must be left out`];
    return [];
  });
}

export type VoiceTestInput = {
  /** The request's steps, from escalationTimeline (./escalation.ts) over untilCallEnd. */
  timeline: Timeline;
  decided_by: string | null;
  calls: CallRow[];
  call: { from: string; to: string };
};

export type VoiceTestResult = Timeline & { decided_by_voice: boolean; decided_during_call: boolean; function_calls: number; passed: boolean };

/** A browser call names no request, so a function call after this call ended belongs to a later one and is left out. */
export const untilCallEnd = (rows: { events: EventRow[]; calls: CallRow[] }, call: { to: string }) => ({ events: rows.events, calls: rows.calls.filter((c) => c.at <= call.to) });

/** Passed = every required step is there, the voice agent made the decision, and it fell inside the call. */
export function scoreVoiceTest({ timeline: t, decided_by, calls, call }: VoiceTestInput): VoiceTestResult {
  const inCall = (at: string | null | undefined) => Boolean(at && at >= call.from && at <= call.to);
  const decided_by_voice = Boolean(decided_by?.startsWith("voice:"));
  const decided_during_call = inCall(t.steps.find((s) => s.step === "decided")?.at);
  const function_calls = calls.filter((c) => c.fn === "voice_decision" && inCall(c.at)).length;
  return { ...t, decided_by_voice, decided_during_call, function_calls, passed: t.complete && decided_by_voice && decided_during_call };
}

// The call from the decision page («Take the call», D142, D150). It starts when the page writes voice.web_started, so the server
// knows its start; the tester's sheet adds only what the browser and the chat showed.

/** `web_call_status`: the HTTP status Kipps gave the frame when it asked for a call. Null = not seen. */
export type PageCallSheet = {
  id: string;
  try: number;
  ended_at: string;
  web_call_status: number | null;
  credits: number | null;
  transcript: TranscriptLine[];
  /** The guest's line after the decision, in WhatsApp. `heard`: the reply gave the decision. Null = not asked. */
  ask: { at: string; reply_at: string | null; heard: boolean } | null;
};

const PAGE_KEYS = ["id", "try", "ended_at", "web_call_status", "credits", "transcript", "ask"];
const ASK_KEYS = ["at", "reply_at", "heard"];
const isTime = (v: unknown): v is string => typeof v === "string" && /([zZ]|[+-]\d\d:?\d\d)$/.test(v) && !Number.isNaN(Date.parse(v));
const unknown = (o: object, keys: string[]) => Object.keys(o).filter((k) => !keys.includes(k)).map((k) => `unknown key ${k}`);

/** Problems of the sheet; empty = usable. An empty transcript is allowed: a call that never connected has none. */
export function checkPageSheet(raw: unknown): string[] {
  const s = (raw ?? {}) as Partial<PageCallSheet>;
  const out = unknown(s, PAGE_KEYS);
  if (typeof s.id !== "string" || !/^esc_[a-z]+$/.test(s.id)) out.push("id must be the request's id");
  if (!Number.isInteger(s.try) || s.try! < 1) out.push("try must be 1 or more");
  if (!isTime(s.ended_at)) out.push("ended_at must be an ISO time with a zone");
  if (s.web_call_status !== null && !Number.isInteger(s.web_call_status)) out.push("web_call_status must be an HTTP status or null");
  if (s.credits !== null && !(typeof s.credits === "number" && s.credits >= 0)) out.push("credits must be a number or null");
  if (!Array.isArray(s.transcript)) out.push("transcript must be a list");
  else if (s.transcript.length) out.push(...checkTranscript(s.transcript));
  // The one-time code of the call stands in the agent's instructions; it does not belong in public evidence.
  if (JSON.stringify(s.transcript ?? "").includes("call_")) out.push("transcript: the call's code must be left out");
  if (s.ask) {
    out.push(...unknown(s.ask, ASK_KEYS).map((p) => `ask: ${p}`));
    if (!isTime(s.ask.at) || !(s.ask.reply_at === null || isTime(s.ask.reply_at))) out.push("ask: at and reply_at must be ISO times with a zone");
    if (typeof s.ask.heard !== "boolean") out.push("ask: heard must be true or false");
  } else if (s.ask !== null) out.push("ask must be an object or null");
  return out;
}

export type PageCallInput = {
  sheet: PageCallSheet;
  voice: VoiceTestResult;
  /** The guest's room, which the page hands to the agent. */
  room: string;
  decided_at: string | null;
  /** Every function call from the request on, not only those during the call. */
  calls: CallRow[];
};

/** Passed = the spoken decision closed the request during the call, and the agent's first line named the guest's room. */
export function scorePageCall({ sheet, voice, room, decided_at, calls }: PageCallInput) {
  const first_line = sheet.transcript.find((l) => l.who === "agent")?.text ?? null;
  const named_room = Boolean(room && first_line?.split(/[^\p{L}\p{N}]+/u).includes(room));
  const answer_sent = decided_at !== null && calls.some((c) => c.answered === sheet.id && c.status < 400 && c.at >= decided_at);
  return { ...voice, passed: voice.passed && named_room, first_line, named_room, answer_sent, guest_told: answer_sent && Boolean(sheet.ask?.heard) };
}
