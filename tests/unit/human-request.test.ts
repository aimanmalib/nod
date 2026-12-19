import { describe, expect, test } from "vitest";
import { runFunction } from "@/src/kipps/functions";
import { deskCtx, GUEST } from "./kipps-fixture";

// X3a: a guest who asks for a person is handed over at once, not asked why. The reason the manager's card shows is the guest's
// own words (config/escalation.json `fill_from_text`), or the agent's English summary when the guest's words are missing.

const ASK = { type: "human_request", ask_en: "Wants to talk to the manager", tried: "none", guest_lang: "hi-Latn", phone: GUEST };

describe("a request for a person needs no reason", () => {
  test("no reason, no booking code: handover, one escalation whose reason is the guest's words", async () => {
    const d = deskCtx();
    const r = await runFunction(d.ctx, "request_action", { ...ASK, guest_text: "Manager se baat karao please" });
    expect(r.body).toMatchObject({ result: "handover", handover: true });
    const esc = d.ctx.store.get(String(r.body.escalation_id));
    expect(esc).toMatchObject({ type: "human_request", guest_text: "Manager se baat karao please" });
    expect(esc!.fields.reason).toBe("Manager se baat karao please");
  });

  test("without the guest's words the English summary stands in", async () => {
    const d = deskCtx();
    const r = await runFunction(d.ctx, "request_action", ASK);
    expect(r.body.result).toBe("handover");
    expect(d.ctx.store.get(String(r.body.escalation_id))!.fields.reason).toBe("Wants to talk to the manager");
  });

  test("a reason the agent passed is kept", async () => {
    const d = deskCtx();
    const r = await runFunction(d.ctx, "request_action", { ...ASK, reason: "billing", guest_text: "Manager please" });
    expect(d.ctx.store.get(String(r.body.escalation_id))!.fields.reason).toBe("billing");
  });

  test("a type that still requires its fields is not filled from the guest's words", async () => {
    const d = deskCtx();
    const r = await runFunction(d.ctx, "request_action", { type: "refund", booking_code: "NOD-0002", guest_text: "पैसा वापस", ask_en: "refund", tried: "none", phone: GUEST });
    expect(r.body.result).toBe("needs_info");
  });
});
