import { describe, expect, test } from "vitest";
import { runFunction } from "@/src/kipps/functions";
import { callsSince } from "@/src/live/calls";
import { summariseS1 } from "@/src/live/s1";
import { phoneShaped, sessionPhone } from "@/src/kipps/session";
import { deskCtx, GUEST, phone, PRIMARY } from "./kipps-fixture";

// The sender's number where the platform puts it (D53). Live run of 18 December: all 13 function calls arrived with no `phone`
// (evidence/spikes/S1.json), so D49's judge stay by number never started. Kipps says a function «uses the phone number of the
// active WhatsApp session» without saying where; Nod now reads it from a header, query parameter or body key whose name matches
// config, and records where it came from — never the number.

const CFG = { key_pattern: "phone|mobile|msisdn|wa_?id|whatsapp|sender|from|caller|contact|customer|user", digits_min: 8, digits_max: 15, keys_max: 40 };
const refund = { type: "refund", amount: "2500", currency: "INR", reason: "tour cancelled", ask_en: "Refund the cancelled tour", lang: "en" };
const digits = GUEST.replace(/\D/g, "");

describe("sessionPhone", () => {
  test("a phone-shaped value under a matching header, query or body key is found, and wins over the model's `phone`", () => {
    expect(sessionPhone({ phone: phone("43") }, { headers: new Headers({ "x-user-phone": GUEST }) }, CFG)).toMatchObject({ phone: GUEST, from: "header:x-user-phone" });
    expect(sessionPhone({}, { query: new URLSearchParams({ wa_id: digits }) }, CFG)).toMatchObject({ phone: digits, from: "query:wa_id" });
    expect(sessionPhone({ contact: { phone_number: GUEST } }, undefined, CFG)).toMatchObject({ phone: GUEST, from: "body:contact.phone_number" });
    expect(sessionPhone({ parameters: { type: "refund" }, user_phone: GUEST }, undefined, CFG)).toMatchObject({ from: "body:user_phone" });
  });

  test("only the model's `phone` = param; nothing phone-shaped = none; names are kept, values never", () => {
    expect(sessionPhone({ phone: GUEST }, undefined, CFG)).toMatchObject({ phone: GUEST, from: "param" });
    const s = sessionPhone({ phone: "the guest's number", booking_code: "NOD-0001", amount: 25000000 }, { headers: new Headers({ "x-nod-key": "k", "user-agent": "x" }) }, CFG);
    expect(s).toMatchObject({ phone: "", from: "none" });
    expect(s.keys).toEqual(["header:user-agent", "body:phone", "body:booking_code", "body:amount"]);
    expect(JSON.stringify(sessionPhone({ phone: GUEST, from: GUEST }, undefined, CFG).keys)).not.toContain(digits.slice(2, 8));
  });

  test("phone shape: 8 to 15 digits with + spaces dashes or brackets; words, codes and short numbers are not", () => {
    expect(phoneShaped(GUEST, CFG)).toBe(GUEST);
    expect(phoneShaped(Number(digits), CFG)).toBe(digits);
    for (const v of ["NOD-0001", "1234567", "call me", "", null, { a: 1 }, "1".repeat(16)]) expect(phoneShaped(v, CFG)).toBe("");
  });

  test("D54: an unreplaced {{phone_number}} placeholder in `phone` counts as no number, never as a guest", () => {
    expect(sessionPhone({ phone: "{{phone_number}}" }, undefined, CFG)).toMatchObject({ phone: "", from: "none" });
  });
});

describe("functions take the session number", () => {
  test("request_action with the number only in a header gets the sender's judge stay (D49) and records where it came from", async () => {
    const { ctx } = deskCtx();
    const start = ctx.now().toISOString();
    const r = await runFunction(ctx, "request_action", refund, { headers: new Headers({ "x-user-phone": GUEST }) });
    expect(r.body).toMatchObject({ result: "sent_to_manager" });
    expect(r.body.judge_stay).toBeTruthy();
    const [row] = callsSince(ctx.db, start);
    expect(row).toMatchObject({ sender: "other", sender_from: "header:x-user-phone" });
    expect(row.request_keys).toContain("body:type");
    expect(JSON.stringify(row)).not.toContain(digits.slice(2, 8));
  });

  test("without a number anywhere nothing changes: needs_info, sender none, from none", async () => {
    const { ctx } = deskCtx();
    const start = ctx.now().toISOString();
    const r = await runFunction(ctx, "request_action", refund);
    expect(r.body.result).toBe("needs_info");
    expect(callsSince(ctx.db, start)[0]).toMatchObject({ sender: "none", sender_from: "none" });
  });

  test("a manager's number in the query reaches manager_inbox, and S1 counts it by source", async () => {
    const { ctx } = deskCtx();
    const start = ctx.now().toISOString();
    expect((await runFunction(ctx, "manager_inbox", {}, { query: { from: PRIMARY.phone } })).body.result).toBe("none");
    const rows = callsSince(ctx.db, start);
    expect(summariseS1(rows)).toMatchObject({ calls: 1, with_phone: 1, manager: 1, passed: true, by_source: { "query:from": 1 } });
  });
});
