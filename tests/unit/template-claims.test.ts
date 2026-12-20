import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// What the README and the site say about the WhatsApp templates follows the evidence files (Y8, second pass):
// - once evidence/templates.json records every submitted template as approved, no text may still say one is waiting;
// - once a live try records Meta's refusal (error 131042) and no delivered-*.json exists, the README limits table names
//   that refusal instead of calling arrival unrecorded.

const root = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
const readme = read("README.md");
const site = ["messages/en.json", "messages/ms.json"].map((p) => [p, read(p)] as const);
const templates = JSON.parse(read("evidence/templates.json")) as { templates_submitted: number; templates_approved: number };
const attempts = readdirSync(new URL("evidence/live/", root)).filter((f) => /-attempt\.json$/.test(f));
const refused = attempts.some((f) => read(`evidence/live/${f}`).includes("131042"));
const delivered =
  existsSync(new URL("evidence/templates/", root)) &&
  readdirSync(new URL("evidence/templates/", root)).some((f) => /^delivered-\d{8}\.json$/.test(f));

describe("template claims follow the evidence", () => {
  test("no text says a template is still waiting for approval when all are approved", () => {
    if (templates.templates_approved < templates.templates_submitted) return;
    const pending = /(still waiting for WhatsApp's approval|waiting for (Meta|WhatsApp) approval|masih menunggu kelulusan)/i;
    for (const [path, text] of [["README.md", readme] as const, ...site]) expect(text, path).not.toMatch(pending);
  });

  test("a recorded Meta refusal is named in the README limits table, not called unrecorded", () => {
    if (!refused || delivered) return;
    const table = readme.slice(readme.indexOf("## Limits"));
    expect(table).not.toMatch(/arrival unrecorded/i);
    expect(table).toMatch(/131042/);
  });
});
