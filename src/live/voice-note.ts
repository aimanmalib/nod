import type { FunctionCall } from "./calls";
import type { ChatLine } from "./conversation";

// One guest voice note on the live chat (docs/LIVE-RUN.md, "Voice note"): what Kipps stored for it, whether the agent understood
// it (the API function it called) and how it answered. The shape Kipps gives an audio message has not been measured yet, so the
// reader records the field names of that message and classes its text; no text, number or id from Kipps is kept.

export type VoiceNotePlan = {
  id: string;
  scenario: string;
  lang: string;
  text: string;
  expect_fn: string;
  expect: string;
  min_overlap: number;
};

export type VoiceNoteScore = {
  id: string;
  scenario: string;
  lang: string;
  expect_fn: string;
  sent: boolean;
  content: "transcript" | "other_text" | "media_link" | "empty" | null;
  transcript_overlap: number | null;
  message_fields: string[];
  called: string[];
  correct: boolean;
  first_reply_s: number | null;
  reply_script: "devanagari" | "latin" | "other" | null;
};

const words = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

/** Share of the planned words found in what Kipps stored for the note (0 to 1, two decimals). */
export function overlap(planned: string, got: string): number {
  const want = words(planned);
  const have = new Set(words(got));
  if (!want.length) return 0;
  return Math.round((want.filter((w) => have.has(w)).length / want.length) * 100) / 100;
}

const script = (s: string): VoiceNoteScore["reply_script"] =>
  /\p{Script=Devanagari}/u.test(s) ? "devanagari" : /[a-z]/i.test(s) ? "latin" : s.trim() ? "other" : null;

function contentOf(text: string, planned: string, min: number): { content: VoiceNoteScore["content"]; transcript_overlap: number } {
  const o = overlap(planned, text);
  if (!text.trim()) return { content: "empty", transcript_overlap: o };
  if (/^\s*https?:\/\/\S+\s*$/i.test(text)) return { content: "media_link", transcript_overlap: o };
  return { content: o >= min ? "transcript" : "other_text", transcript_overlap: o };
}

/** The first guest line from `since` is the voice note; its calls run to the next guest line, its reply is the first agent line. */
export function scoreVoiceNote(plan: VoiceNotePlan, lines: ChatLine[], calls: FunctionCall[], fields: (at: string) => string[], slackS: number, end: string = new Date().toISOString()): VoiceNoteScore {
  const base = { id: plan.id, scenario: plan.scenario, lang: plan.lang, expect_fn: plan.expect_fn };
  const t = (iso: string) => new Date(iso).getTime();
  const note = lines.find((l) => l.from === "guest");
  if (!note) {
    return { ...base, sent: false, content: null, transcript_overlap: null, message_fields: [], called: [], correct: false, first_reply_s: null, reply_script: null };
  }
  const next = lines.find((l) => l.from === "guest" && t(l.at) > t(note.at));
  const start = t(note.at) - slackS * 1000;
  const stop = next ? t(next.at) - slackS * 1000 : t(end);
  const called = calls.filter((c) => t(c.at) >= start && t(c.at) < stop).map((c) => c.fn);
  const reply = lines.find((l) => l.from === "agent" && t(l.at) > t(note.at) && (!next || t(l.at) < t(next.at)));
  return {
    ...base,
    sent: true,
    ...contentOf(note.text, plan.text, plan.min_overlap),
    message_fields: fields(note.at),
    called,
    correct: called.includes(plan.expect_fn),
    first_reply_s: reply ? Math.round((t(reply.at) - t(note.at)) / 100) / 10 : null,
    reply_script: reply ? script(reply.text) : null,
  };
}
