import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// D135: a figure from outside carries its source and its region wherever it is quoted, and the security report is named with its date
// only. The report promised that the repository says nothing about what was found, so a count of findings fails here.

const root = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
const flat = (p: string) => read(p).replace(/\]\([^)]*\)/g, "").replace(/\[/g, "").replace(/\s+/g, " ");
const report = "evidence/security-report-sent.json";
const quoting = ["README.md", "docs/submission/FORM.md"];

describe("claims with a source outside the evidence folder", () => {
  test.each(quoting)("%s: the study's figures come with its name, its region and a link", (p) => {
    expect(flat(p)).toMatch(/J\.D\. Power's 2025 North America hotel study, 12% of stays had a problem, and satisfaction fell from 677 to 460 out of 1,000/);
    expect(read(p)).toMatch(/https:\/\/www\.hotel-online\.com\/\S+j-d-power\S*/);
  });

  test("the security report is said to be sent only with its record, which holds the date and the channel", () => {
    for (const p of ["README.md", "docs/JUDGE-GUIDE.md"]) expect(flat(p)).toContain("security report was sent to Kipps privately on 22 December");
    expect(flat("docs/submission/FORM.md")).toContain("a private security report on 22 December");
    expect(existsSync(new URL(report, root))).toBe(true);
    const record = JSON.parse(read(report));
    expect(Object.keys(record).sort()).toEqual(["how", "sent"]);
    expect(record.sent).toBe("2026-12-22");
  });

  test("no public text counts the security findings", () => {
    const counted = /\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+) (security|privacy) (findings?|issues?|problems?|vulnerabilit(y|ies))\b/i;
    for (const p of [...quoting, report, "docs/JUDGE-GUIDE.md", "docs/LIMITS.md", "docs/KIPPS-FEEDBACK.md", "docs/PRESENTATION.md", "CHANGELOG.md"]) expect(read(p), p).not.toMatch(counted);
  });
});
