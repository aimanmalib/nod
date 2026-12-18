import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { FunctionCall } from "@/src/live/calls";
import { messageFields, pickConversation, type ChatLine } from "@/src/live/conversation";
import { scoreRun, type LivePlan } from "@/src/live/score";
import { overlap, scoreVoiceNote, type VoiceNotePlan } from "@/src/live/voice-note";

// The voice note of the live run (docs/LIVE-RUN.md, "Voice note"): the plan, how what Kipps stored is classed, the call window and
// the reply script. Kipps' shape for an audio message is unmeasured, so fixtures cover text, a link and nothing. Numbers are built
// from pieces, never written whole.

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8"));
const plan = read("config/live-run.json") as LivePlan & { voice_note: VoiceNotePlan };
const note = plan.voice_note;
const suite = new Map<string, { lang: string; guest: string; steps: { fn: string }[] }>(
  ["escalate", "needs-info", "resolve", "teach"].flatMap((f) => read(`tests/scenarios/${f}.json`).scenarios.map((s: { id: string }) => [s.id, s])),
);

const T0 = Date.parse("2026-12-18T10:00:00Z");
const iso = (s: number) => new Date(T0 + s * 1000).toISOString();
const g = (s: number, text: string): ChatLine => ({ from: "guest", text, at: iso(s) });
const ag = (s: number, text: string): ChatLine => ({ from: "agent", text, at: iso(s) });
const call = (s: number, fn: string, result: string | null = null): FunctionCall =>
  ({ at: iso(s), fn, status: 200, result, booking_code: null, sender: null });
const noFields = () => [];

describe("config/live-run.json voice_note", () => {
  test("is the guest line of a Hindi suite scenario, with the suite's first function, and not one of the 20 messages", () => {
    const s = suite.get(note.scenario);
    expect(s).toBeDefined();
    expect([note.text, note.lang, note.expect_fn]).toEqual([s!.guest, "hi", s!.steps[0].fn]);
    expect(plan.messages.map((m) => m.text)).not.toContain(note.text);
    expect(note.min_overlap).toBeGreaterThan(0);
    expect(note.min_overlap).toBeLessThanOrEqual(1);
  });

  test("docs/LIVE-RUN.md names the scenario, the flag and the evidence file", () => {
    const doc = readFileSync(new URL("../../docs/LIVE-RUN.md", import.meta.url), "utf8");
    for (const s of [note.scenario, "--voice-note", "--voice-source", "evidence/live/voice-note-<YYYYMMDD>.json"]) expect(doc).toContain(s);
  });
});

describe("scoreVoiceNote", () => {
  test("a transcript: the expected call in its window, the first reply in Devanagari, a call after the next guest line left out", () => {
    const lines = [g(0, note.text), ag(9, "ठीक है, मैंने मैनेजर से पूछा है।"), g(60, "ok"), ag(62, "Sure")];
    const calls = [call(-2, "request_action", "sent_to_manager"), call(61, "answer_lookup")];
    const r = scoreVoiceNote(note, lines, calls, noFields, plan.window_slack_s, iso(120));
    expect([r.sent, r.content, r.transcript_overlap, r.called, r.correct, r.first_reply_s, r.reply_script]).toEqual([
      true, "transcript", 1, ["request_action"], true, 9, "devanagari",
    ]);
  });

  test("classes what Kipps stored: a partly heard transcript, other text, a media link, nothing", () => {
    const half = note.text.split(" ").slice(0, Math.ceil(note.text.split(" ").length * note.min_overlap)).join(" ");
    const kind = (text: string) => scoreVoiceNote(note, [g(0, text)], [], noFields, plan.window_slack_s, iso(30)).content;
    expect([kind(half), kind("hello there"), kind(["https://", "media.example", "/a.ogg"].join("")), kind("  ")]).toEqual([
      "transcript", "other_text", "media_link", "empty",
    ]);
  });

  test("no guest line from --since: not sent, nothing else claimed", () => {
    const r = scoreVoiceNote(note, [ag(5, "hi")], [call(6, "request_action")], noFields, plan.window_slack_s, iso(30));
    expect([r.sent, r.content, r.called, r.correct, r.reply_script]).toEqual([false, null, [], false, null]);
  });

  test("a wrong function is not correct; a Latin reply is named so", () => {
    const r = scoreVoiceNote(note, [g(0, note.text), ag(4, "Okay, noted")], [call(2, "answer_lookup")], noFields, plan.window_slack_s, iso(30));
    expect([r.correct, r.reply_script]).toEqual([false, "latin"]);
  });

  test("overlap ignores punctuation and case", () => {
    expect(overlap("Can I stay, please?", "can i STAY please")).toBe(1);
    expect(overlap("one two three four", "one two")).toBe(0.5);
  });
});

describe("messageFields", () => {
  test("names the fields of the guest message stored at that time, never values", () => {
    const num = ["+91", "90000", "00042"].join(" ");
    const pages = [
      {
        results: [
          {
            phone_number: num.replace(/\D/g, ""),
            messages: [
              { role: "user", content: "", created_at: "2026-12-18T10:00:00", media_url: "x", message_type: "audio" },
              { role: "assistant", content: "ok", created_at: "2026-12-18T10:00:05" },
            ],
          },
        ],
      },
    ];
    const at = pickConversation(pages, num).lines[0].at;
    expect(messageFields(pages, num, at)).toEqual(["content", "created_at", "media_url", "message_type", "role"]);
    expect(messageFields(pages, num, iso(99))).toEqual([]);
  });
});

describe("the 20-message score with a voice note between lr-19 and lr-20", () => {
  test("lr-19 keeps its own call and lr-20 is still found: the note's window is its own", () => {
    const [m19, m20] = plan.messages.slice(-2);
    const mini = { ...plan, messages: [m19, m20] };
    const lines = [g(0, m19.text), ag(5, "ok"), g(30, note.text), ag(35, "ok"), g(60, m20.text)];
    const calls = [call(2, m19.expect_fn), call(32, note.expect_fn), call(62, m20.expect_fn, "handover")];
    const r = scoreRun(mini, lines, calls, iso(120));
    expect(r.messages.map((m) => [m.id, m.sent, m.called])).toEqual([
      [m19.id, true, [m19.expect_fn]],
      [m20.id, true, [m20.expect_fn]],
    ]);
  });
});
