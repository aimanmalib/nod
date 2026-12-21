import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// Every read-back of the live voice note (evidence/live/voice-note-<YYYYMMDD>.json, written by `npm run live:read -- --voice-note`)
// is cited in docs/LIMITS.md, and what LIMITS says matches it: not understood, no transcript, no function call. A read-back taken
// with the dashboard's voice-notes switch on (`kipps_setting`) must be stated as such, so LIMITS cannot keep blaming a setting
// that was already changed (Y6, 20 Dec).

const root = new URL("../../", import.meta.url);
const read = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const limits = readFileSync(new URL("docs/LIMITS.md", root), "utf8");
const files = readdirSync(new URL("evidence/live/", root)).filter((f) => /^voice-note-\d{8}\.json$/.test(f)).sort();
type Choices = { providers: string[]; own_key_list: string };
type Back = { sent: boolean; content: string; called: string[]; correct: boolean; kipps_setting?: { voice_notes_support: boolean; stt_choices?: Choices } };

describe("voice-note read-backs in docs/LIMITS.md", () => {
  test("there is at least one read-back", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  test.each(files)("%s is cited and its outcome stated", (f) => {
    const back = read(`evidence/live/${f}`) as Back;
    const bullet = limits.split("\n- ").find((b) => b.includes(`evidence/live/${f}`));
    expect(bullet, `docs/LIMITS.md cites evidence/live/${f}`).toBeDefined();
    if (!back.sent) return;
    if (!back.correct) expect(bullet).toMatch(/not understood/i);
    if (back.content !== "transcript") expect(bullet).toMatch(/no transcript/i);
    if (!back.called.length) expect(bullet).toMatch(/no function call/i);
    if (back.kipps_setting?.voice_notes_support) expect(bullet).toMatch(/switch was turned on/i);
    // A read of the agent page's speech-to-text choices (Y6, 21 Dec) is listed, with the own-key choice Nod does not take.
    const choices = back.kipps_setting?.stt_choices;
    if (choices) {
      for (const p of choices.providers) expect(bullet!.toLowerCase()).toContain(p.toLowerCase());
      expect(bullet).toMatch(/\bown (OpenAI|Gemini|provider|API)\b[^.]*\bkey/i);
    }
  });
});
