import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// The agent's model was changed because of one voice note (D148). Two mistakes to keep out: a claim wider than the one note that was
// measured, and texts that still say voice notes are not understood after a trial was kept.

const root = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
type Kept = { model: string; keep: boolean; left_on: string; voice_source: string; messages: { ok: boolean }[]; messages_ok: number; voice_note: { understood: boolean } };
const file = readdirSync(new URL("evidence/live/", root)).filter((f) => /^voice-note-\d{8}-understood\.json$/.test(f)).sort().at(-1)!;
const kept = JSON.parse(read(`evidence/live/${file}`)) as Kept;
const limits = read("docs/LIMITS.md");

describe("the kept voice-note trial", () => {
  test("its file says kept, understood, and every typed message right", () => {
    expect(kept).toMatchObject({ keep: true, left_on: "trial", voice_note: { understood: true } });
    expect(kept.messages_ok).toBe(kept.messages.length);
  });

  test("README, form and limits link it, and the limits say how little it is", () => {
    for (const p of ["README.md", "docs/submission/FORM.md", "docs/LIMITS.md"]) expect(read(p), p).toContain(`evidence/live/${file}`);
    const bullet = limits.split("\n- ").find((b) => b.startsWith("**What that does not show.**"))!;
    expect(bullet).toMatch(/One voice note/);
    if (kept.voice_source === "tts") expect(bullet).toMatch(/synthetic voice/);
  });

  test("no overview row or heading still says the live agent does not understand one", () => {
    const heads = limits.split("\n").filter((l) => l.startsWith("## ") || l.startsWith("|"));
    for (const l of heads) expect(l).not.toMatch(/voice notes? (are|is) not understood|does not understand a voice note/i);
  });

  test("the agent file names the model the trial kept, above the pasted part", () => {
    const head = read("kipps/agent.md").split("\n---\n")[0].toLowerCase();
    expect(head).toContain(kept.model.replace(/^gemini-(.*)-flash$/, "gemini $1 flash"));
  });
});
