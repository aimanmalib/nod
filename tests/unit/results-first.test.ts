import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// Results first, limits in their own place (D145): the README's two tables say what works and link to «Limits» for the rest; every
// failure that left a table is still told there. The judge guide counts the contact fields from config and does not say the
// manager never leaves WhatsApp, because the decision is taken on a web page.

const root = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
const readme = read("README.md");
const guide = read("docs/JUDGE-GUIDE.md");
const limits = read("docs/LIMITS.md");
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

describe("results first", () => {
  test("no row of the README's main tables tells a failure; the Limits section does", () => {
    const at = readme.indexOf("## Limits");
    const rows = readme.slice(0, at).split("\n").filter((l) => l.startsWith("|"));
    expect(rows.length).toBeGreaterThan(10);
    for (const r of rows) expect(r).not.toMatch(/false approval|refused|not saved|\bwrong\b/i);
    const told = readme.slice(at);
    for (const f of [/false approval/i, /131042/, /not saved/, /both wrong/, /`decide_request`[^.]*not yet called/]) expect(told).toMatch(f);
  });

  test("what every submission must show is within the README's first 80 lines", () => {
    expect(readme.split("\n").slice(0, 80).join("\n")).toMatch(/## Every submission must show[\s\S]*Bonus: voice/);
  });

  test("the custom-field count is the one in config", () => {
    const n = Object.keys(JSON.parse(read("config/nod.json")).kipps.contacts.fields).length;
    for (const t of [readme, guide]) {
      const said = [...t.matchAll(/\b(\w+) custom\s+fields/gi)].map((m) => m[1].toLowerCase()).filter((w) => WORDS.includes(w));
      expect(said.length).toBeGreaterThan(0);
      for (const w of said) expect(w).toBe(WORDS[n]);
    }
    expect(guide).not.toMatch(/never leave WhatsApp/i);
  });

  test("the guide's WhatsApp steps are the measured session's, with its seconds", () => {
    const file = "evidence/live/20261222-judge-minutes-attempt.json";
    const d = JSON.parse(read(file)).first_minutes as { messages: { text: string }[]; seconds_ask_to_approval: number };
    const part = guide.slice(guide.indexOf("## On WhatsApp"), guide.indexOf("## The live desk"));
    expect(part).toContain(file);
    expect(part).toContain(`${d.seconds_ask_to_approval} seconds after the ask`);
    for (const m of d.messages.slice(0, 4)) expect(part).toContain(`«${m.text}»`);
  });

  test("every link inside the LIMITS overview reaches a heading", () => {
    const slug = (h: string) => h.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-");
    const heads = new Set(limits.split("\n").filter((l) => l.startsWith("## ")).map((l) => slug(l.slice(3))));
    const links = [...limits.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThan(5);
    for (const l of links) expect([...heads]).toContain(l);
  });
});
