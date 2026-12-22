import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// The slides and the talk follow the voice evidence, and the PDF is the one built from the slide source (F13).

const root = new URL("../../", import.meta.url);
const bytes = (p: string) => readFileSync(new URL(p, root));
const text = (p: string) => bytes(p).toString("utf8");
const sha = (p: string) => createHash("sha256").update(bytes(p)).digest("hex");
const pass = readdirSync(new URL("evidence/voice/", root)).filter((n) => /^\d{8}-web-test\.json$/.test(n)).at(-1);

describe("deck", () => {
  test("once a voice pass is on file, the slides and the talk name it a web test call and do not call the voice step off", () => {
    if (!pass) return;
    expect(text("deck/kandungan.json")).toContain(`evidence/voice/${pass}`);
    for (const p of ["deck/kandungan.json", "docs/PRESENTATION.md"]) {
      expect(text(p), p).toMatch(/web test call/);
      expect(text(p), p).toMatch(/no phone rang/);
      expect(text(p), p).not.toMatch(/switched off/);
    }
  });

  test("the committed PDF was built from the committed slide source", () => {
    const built = JSON.parse(text("deck/JANA.json")) as { pdf: string; sha256_pdf: string; kandungan: { fail: string; sha256: string } };
    expect(sha(built.kandungan.fail)).toBe(built.kandungan.sha256);
    expect(sha(built.pdf)).toBe(built.sha256_pdf);
  });
});
