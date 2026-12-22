import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// The public texts quote the LATEST full run of the 20 messages, with its own figures, and do not hide what it got wrong (D131).

const root = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
type Run = { since: string; sent: number; planned: number; functions_correct: number; escalations: { planned: number; reached_manager: number }; messages: { id: string; called: string[]; correct: boolean }[] };
const runs = readdirSync(new URL("evidence/live/", root))
  .filter((n) => /^\d{8}(-rerun\d*)?\.json$/.test(n))
  .map((file) => ({ file, run: JSON.parse(read(`evidence/live/${file}`)) as Run }))
  .filter(({ run }) => run.sent === run.planned)
  .sort((a, b) => a.run.since.localeCompare(b.run.since));
const { file, run } = runs.at(-1)!;
const day = new Date(run.since).getUTCDate();
const score = `${run.functions_correct} of ${run.sent}`;
const reached = run.escalations.reached_manager;

describe("the latest full live run", () => {
  test("README and form link it and give its score and escalations", () => {
    for (const p of ["README.md", "docs/submission/FORM.md", "docs/LIMITS.md"]) expect(read(p), p).toContain(`evidence/live/${file}`);
    expect(read("README.md")).toContain(`${score} planned guest messages`);
    expect(read("README.md")).toContain(`${reached} of ${run.escalations.planned} planned escalations`);
    expect(read("docs/submission/FORM.md")).toContain(`${score} right function calls`);
  });

  test("the site, in both languages, and the deck name its day and its score", () => {
    for (const [lang, month] of [["en", "December"], ["ms", "Disember"]]) {
      const said = JSON.stringify(JSON.parse(read(`messages/${lang}.json`))).match(/"(agentNote|liveA)":"[^"]+"/g)!;
      expect(said).toHaveLength(2);
      for (const s of said) expect(s).toMatch(new RegExp(`${day} ${month}\\D+${run.functions_correct} `));
    }
    expect(read("deck/kandungan.json")).toContain(`${day} December: ${score} right calls`);
  });

  test("the outcomes file agrees with it on every call, and its wrong answers are said in public", () => {
    const path = `evidence/live/${file.replace(".json", "-outcomes.json")}`;
    expect(existsSync(new URL(path, root))).toBe(true);
    const out = JSON.parse(read(path)) as { messages: { id: string; called: string[] }[]; totals: { wrong_facts: string[] } };
    const by = new Map(out.messages.map((m) => [m.id, m.called]));
    for (const m of run.messages) expect(m.called.slice(0, by.get(m.id)!.length), m.id).toEqual(by.get(m.id));
    for (const id of out.totals.wrong_facts) expect(run.messages.find((m) => m.id === id)?.correct, id).toBe(false);
    if (!out.totals.wrong_facts.length) return;
    for (const p of ["README.md", "docs/submission/FORM.md", "messages/en.json", "deck/kandungan.json", "docs/PRESENTATION.md"]) expect(read(p), p).toMatch(/wrong/);
  });
});
