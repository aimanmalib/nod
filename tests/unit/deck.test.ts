import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// The PDF is the one built from the slide source (F13). The slides' voice figure is checked in voice-page-call.test.ts.

const root = new URL("../../", import.meta.url);
const bytes = (p: string) => readFileSync(new URL(p, root));
const text = (p: string) => bytes(p).toString("utf8");
const sha = (p: string) => createHash("sha256").update(bytes(p)).digest("hex");

describe("deck", () => {
  test("the committed PDF was built from the committed slide source", () => {
    const built = JSON.parse(text("deck/JANA.json")) as { pdf: string; sha256_pdf: string; kandungan: { fail: string; sha256: string } };
    expect(sha(built.kandungan.fail)).toBe(built.kandungan.sha256);
    expect(sha(built.pdf)).toBe(built.sha256_pdf);
  });
});
