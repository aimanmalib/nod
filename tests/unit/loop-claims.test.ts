import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// Once a live try records the guest getting the manager's answer (guest_answered not null), no text may still say the
// guest was not told or that arrival is unrecorded, and the form's Kipps answer states the closed loop (Y8 fourth pass).

const root = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
const attempts = readdirSync(new URL("evidence/live/", root)).filter((f) => /-attempt\.json$/.test(f));
const answered = attempts.filter((f) => {
  const d = JSON.parse(read(`evidence/live/${f}`)) as { guest_answered?: string | null };
  return typeof d.guest_answered === "string" && d.guest_answered.length > 0;
});
const form = read("docs/submission/FORM.md");
const kipps = form.slice(form.indexOf("<!-- kipps start -->"), form.indexOf("<!-- kipps end -->"));

describe("closed-loop claims follow the evidence", () => {
  test("no text still says the guest was not told", () => {
    if (answered.length === 0) return;
    const stale = /(guest not told|guest was not told|that guest was not told|arrival is not recorded|ketibaannya tidak direkodkan)/i;
    const files = ["README.md", "messages/en.json", "messages/ms.json", "deck/kandungan.json"];
    for (const p of files) expect(read(p), p).not.toMatch(stale);
    expect(kipps).not.toMatch(stale);
  });

  test("the form's Kipps answer states the closed loop and the claim table cites the try", () => {
    if (answered.length === 0) return;
    expect(kipps).toMatch(/the guest got the answer in the same WhatsApp chat/);
    expect(answered.some((f) => form.includes(`evidence/live/${f}`))).toBe(true);
  });

  test("the rating question that comes with the decision is said only while a cited reading shows the score on the contact", () => {
    expect(kipps).toMatch(/decision reply asks for a 1 to 5 rating, and the score goes onto the contact/);
    const shown = readdirSync(new URL("evidence/live/", root)).filter((f) => /-judge-first-minutes\.json$/.test(f)).filter((f) => {
      const m = (JSON.parse(read(`evidence/live/${f}`)) as { first_minutes?: { rating_asked?: boolean; rating?: { score?: number; kipps_contact_csat?: number } } }).first_minutes;
      return m?.rating_asked === true && typeof m.rating?.score === "number" && m.rating.kipps_contact_csat === m.rating.score;
    });
    expect(shown.some((f) => form.includes(`evidence/live/${f}`))).toBe(true);
  });

  test("«closed with the approval tag» is said only while a cited contact reading shows it", () => {
    expect(kipps).toMatch(/Kipps contact closed with the approval tag/);
    const shown = readdirSync(new URL("evidence/live/", root)).filter((f) => /-contact-after\.json$/.test(f)).filter((f) => {
      const d = JSON.parse(read(`evidence/live/${f}`)) as { fields?: { stage?: string }; nod_tags?: string[] };
      return d.fields?.stage === "closed" && (d.nod_tags ?? []).some((t) => /^nod:[a-z_]+:approved$/.test(t));
    });
    expect(shown.some((f) => form.includes(`evidence/live/${f}`))).toBe(true);
  });

  test("the number of platform issues is the number of rows in docs/KIPPS-FEEDBACK.md", () => {
    const rows = read("docs/KIPPS-FEEDBACK.md").split("\n").filter((l) => /^\|\s*\d+\s*\|/.test(l)).length;
    const said = [...form.matchAll(/(\d+) platform issues/g)].map((m) => Number(m[1]));
    expect(rows).toBeGreaterThan(0);
    expect(kipps).toMatch(/\d+ platform issues/);
    expect(said).toEqual(said.map(() => rows));
  });
});
