import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// evidence/live/20261219-languages.json: the reply language and script of every Hindi and Hinglish message of the second live run
// (W7). The labels were read from the run's screen captures; this test keeps the file in step with the plan, the run's own read-back
// and its totals, and keeps the voice-note outcome stated in docs/LIMITS.md.

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8"));
type Row = { id: string; lang: string; reply_lang: string; reply_script: string; reply_kind: string };
type Total = { messages: number; replied_in_hindi: number; reply_script: Record<string, number> };
const ev = read("evidence/live/20261219-languages.json") as {
  run_file: string; messages: Row[]; totals: Record<string, Total>; voice_note: { sent: boolean };
};
const plan = read("config/live-run.json") as { messages: { id: string; lang: string }[] };
const LANGS = ["hi", "hi-Latn"];

describe("live run languages (evidence/live/20261219-languages.json)", () => {
  test("covers exactly the plan's Hindi and Hinglish messages, with the plan's language", () => {
    const want = plan.messages.filter((m) => LANGS.includes(m.lang)).map((m) => [m.id, m.lang]);
    expect(ev.messages.map((m) => [m.id, m.lang])).toEqual(want);
  });

  test("agrees with the run's own read-back: every message was sent", () => {
    const run = read(`evidence/live/${ev.run_file}`) as { messages: { id: string; lang: string; sent: boolean }[] };
    const byId = new Map(run.messages.map((m) => [m.id, m]));
    for (const m of ev.messages) expect(byId.get(m.id)).toMatchObject({ lang: m.lang, sent: true });
  });

  test("labels come from the closed sets the method names", () => {
    for (const m of ev.messages) {
      expect(["hi", "en", "ms", "other"]).toContain(m.reply_lang);
      expect(["devanagari", "latin", "mixed"]).toContain(m.reply_script);
      expect(["answer", "question", "error"]).toContain(m.reply_kind);
    }
  });

  test("totals are counted from the rows", () => {
    for (const lang of LANGS) {
      const rows = ev.messages.filter((m) => m.lang === lang);
      const scripts: Record<string, number> = {};
      for (const m of rows) scripts[m.reply_script] = (scripts[m.reply_script] ?? 0) + 1;
      expect(ev.totals[lang]).toEqual({
        messages: rows.length,
        replied_in_hindi: rows.filter((m) => m.reply_lang === "hi").length,
        reply_script: scripts,
      });
    }
  });

  test("the voice-note outcome is stated in docs/LIMITS.md: unsent, or its read-back", () => {
    const limits = readFileSync(new URL("../../docs/LIMITS.md", import.meta.url), "utf8");
    expect(limits).toContain("evidence/live/20261219-languages.json");
    const clip = read("evidence/live/voice-note-clip.json") as { sent: boolean };
    if (!clip.sent) {
      expect(limits).toMatch(/voice note[^\n]*not (been )?sent/i);
      return;
    }
    const back = read("evidence/live/voice-note-20261219.json") as { sent: boolean; content: string; called: string[]; correct: boolean };
    expect(back.sent).toBe(true);
    expect(limits).toContain("evidence/live/voice-note-20261219.json");
    if (!back.correct) expect(limits).toMatch(/voice note[^\n]*not understood/i);
    if (back.content !== "transcript") expect(limits).toMatch(/no transcript/i);
    if (!back.called.length) expect(limits).toMatch(/no function call/i);
  });

  test("docs/LIMITS.md Hindi section: every bullet on its own line, no spliced or left-over sentence", () => {
    const limits = readFileSync(new URL("../../docs/LIMITS.md", import.meta.url), "utf8");
    const start = limits.indexOf("## Hindi and Hinglish");
    const section = limits.slice(start, limits.indexOf("\n## ", start + 1));
    expect(start).toBeGreaterThan(-1);
    for (const line of section.split("\n")) {
      expect(line.indexOf("- **"), line).toBeLessThanOrEqual(0);
      expect(line.replace(/`[^`]*`/g, ""), line).not.toMatch(/\.[a-z]/);
    }
  });

  test("a reply line quoted in docs/LIMITS.md for the voice note is the one recorded from the capture", () => {
    const limits = readFileSync(new URL("../../docs/LIMITS.md", import.meta.url), "utf8").replace(/\n\s*/g, " ");
    const rec = read("evidence/live/voice-note-clip.json") as { sent: boolean; reply?: { kind: string; text: string } };
    if (!rec.sent) return;
    expect(rec.reply?.kind).toBe("platform");
    const quoted = limits.match(/platform line, "([^"]+)"/);
    expect(quoted?.[1]).toBe(rec.reply?.text);
  });

  test("the voice clip matches its record and says the planned line", () => {
    const rec = read("evidence/live/voice-note-clip.json") as {
      id: string; file: string; sha256: string; source: string; sent: boolean; round_trip: { language: string };
    };
    const clip = readFileSync(new URL(`../../${rec.file}`, import.meta.url));
    expect(createHash("sha256").update(clip).digest("hex")).toBe(rec.sha256);
    expect(rec).toMatchObject({ id: (plan as unknown as { voice_note: { id: string } }).voice_note.id, source: "tts" });
    expect(rec.round_trip.language).toBe("hin");
    if (!rec.sent) expect(ev.voice_note.sent).toBe(false);
  });
});
