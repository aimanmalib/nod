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
