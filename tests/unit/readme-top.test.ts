import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// A judge with two minutes reads the top of the README (D119): the promise, four live proofs with their files, and what to
// press. The figures there are the ones in the files they link to.

const root = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
const readme = read("README.md");
const top = readme.split("\n").slice(0, 16);
const proofs = top.filter((l) => l.startsWith("- "));
const MAX_WORDS = 1700;
const WORDS = ["zero", "one", "two", "three", "four", "five", "six"];

function cited(line: string) {
  const path = line.match(/\((evidence\/live\/[^)]+\.json)\)/)?.[1];
  expect(path, line).toBeDefined();
  expect(existsSync(new URL(path!, root)), path).toBe(true);
  return JSON.parse(read(path!));
}
const proof = (word: RegExp) => {
  const line = proofs.find((l) => word.test(l));
  expect(line, String(word)).toBeDefined();
  return { line: line!, file: cited(line!) };
};

describe("the README opens for a judge with two minutes", () => {
  test("it is short, and its first 16 lines hold four live proofs and the judges' path", () => {
    expect(readme.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(MAX_WORDS);
    expect(proofs).toHaveLength(4);
    for (const l of proofs) cited(l);
    expect(top.join("\n")).toMatch(/\*\*Judges, two minutes:\*\*.*\/stage\).*\/try\)/);
  });

  test("the approval: the seconds and the guest being told are in the try it links", () => {
    const { line, file } = proof(/approved with one tap/);
    expect(file.decision).toContain(`${line.match(/(\d+) seconds after the ask/)![1]} s after the ask`);
    expect(file.guest_answered).toBeTruthy();
  });

  test("the contact: the stage and tag are in the reading it links", () => {
    const { line, file } = proof(/Kipps contact/);
    expect(line).toContain(`stage \`${file.fields.stage}\``);
    expect(file.nod_tags).toContain(line.match(/`(nod:[^`]+)`/)![1]);
  });

  test("the run: the count and the languages are in the run it links", () => {
    const { line, file } = proof(/right function call/);
    expect(line).toContain(`${file.functions_correct} of ${file.sent} planned guest messages`);
    const langs = new Set(file.messages.map((m: { lang: string }) => m.lang)).size;
    expect(line).toContain(`in ${WORDS[langs]} languages`);
  });

  test("the voice note: the hour, the day and the synthetic voice are the kept trial's", () => {
    const { line, file } = proof(/voice note/);
    const plan = JSON.parse(read("config/live-run.json")).model_trial as { note_until_time: string };
    expect(file).toMatchObject({ keep: true, voice_source: "tts", voice_note: { understood: true, called: ["request_action"] } });
    expect(line).toMatch(/stock voice/);
    expect(line).toContain(`${Number(plan.note_until_time.slice(0, 2)) - 12} pm`);
    expect(line).toContain(`${new Date(file.session.from).getUTCDate()} December`);
  });
});
