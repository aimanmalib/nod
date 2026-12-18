import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
// @ts-expect-error plain ES module script without types
import { describeAnswer, followupTemplates, refusal, sendBody } from "../../scripts/kipps-template-send.mjs";

// The one-shot template send (W5): it may only send an approved follow-up template, once a day, above the credit floor, and
// it never records a number or a message id. Fixture readings, fictional numbers.

const nod = JSON.parse(readFileSync(new URL("../../config/nod.json", import.meta.url), "utf8"));
const budget = { judge_reserve: 300, guard: { margin_above_reserve: 50, stops: ["development"] } };
const credits = (balance: number | null) => ({ readings: [{ at: "2026-12-18T20:55Z", balance, source: "dashboard" }] });
const reading = (status: string) => ({ templates: [{ name: "nod_csat_en", status }, { name: "nod_manager_card_en", status: "APPROVED" }] });
const base = { nod, budget, credits: credits(900), name: "nod_csat_en", sentToday: false };

describe("kipps:template-send", () => {
  test("the follow-up templates come from config, one per listed language", () => {
    expect(followupTemplates(nod)).toEqual([
      ...nod.csat.template_langs.map((l: string) => nod.csat.template.replace("{lang}", l)),
      ...nod.fix_check.template_langs.map((l: string) => nod.fix_check.template.replace("{lang}", l)),
    ]);
  });

  test("an approved follow-up template above the floor may be sent", () => {
    expect(refusal({ ...base, reading: reading("APPROVED") })).toBeNull();
  });

  test("pending, unknown, non-follow-up, second send or low balance are refused", () => {
    expect(refusal({ ...base, reading: reading("PENDING") })).toMatch(/PENDING/);
    expect(refusal({ ...base, reading: { templates: [] } })).toMatch(/not in the reading/);
    expect(refusal({ ...base, name: "nod_manager_card_en", reading: reading("APPROVED") })).toMatch(/not a follow-up/);
    expect(refusal({ ...base, sentToday: true, reading: reading("APPROVED") })).toMatch(/no second send/);
    expect(refusal({ ...base, credits: credits(350), reading: reading("APPROVED") })).toMatch(/above 350/);
    expect(refusal({ ...base, credits: credits(null), reading: reading("APPROVED") })).toMatch(/balance/);
  });

  test("the body is the server's: to, template_name, the request id as the one body parameter", () => {
    expect(sendBody("x", "nod_csat_en", "w5test")).toEqual({ to: "x", template_name: "nod_csat_en", parameters: { body: ["w5test"] } });
  });

  test("the recorded answer carries no number and no message id", () => {
    const phone = ["+91", "90000", "00042"].join(" ");
    const text = JSON.stringify({ status: "sent", message: `queued for ${phone}`, message_id: "wamid.HBgM123=", success: true, to: phone });
    const d = describeAnswer(200, 120, text);
    expect(JSON.stringify(d)).not.toMatch(/00042|wamid\.H/);
    expect(d).toMatchObject({ http: 200, success: true, values: { status: "sent" } });
    expect(describeAnswer(500, 5, `oops ${phone}`).body_text).not.toMatch(/00042/);
  });
});
