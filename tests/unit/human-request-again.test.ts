import { describe, expect, test } from "vitest";
import { dedupeKey } from "@/src/policy/engine";
import { runFunction } from "@/src/kipps/functions";
import { deskCtx, GUEST, phone } from "./kipps-fixture";

// D132, from the run of 22 December (evidence/live/20261222-rerun20-outcomes.json, lr-20): a guest who asked for a person was told
// the manager already had the request, because the same sentence, sent days earlier without a booking code, had run out and still
// counted as open. A person's request blocks a repeat only while it waits, and only for the guest who made it.

const OTHER = phone("43");
const WORDS = "Manager se baat karao please";
const ASK = { type: "human_request", ask_en: "Wants to talk to the manager", tried: "none", guest_lang: "hi-Latn", guest_text: WORDS };

type Desk = ReturnType<typeof deskCtx>;
const ask = async (d: Desk, input: Record<string, unknown>) => (await runFunction(d.ctx, "request_action", { ...ASK, ...input })).body;
const expire = (d: Desk, id: unknown) => d.ctx.store.move(String(id), "expired", { outcome: "stay_open_with_person", next_due_at: null });

describe("asking for a person again", () => {
  test("two guests with the same words, no booking code: both are handed over", async () => {
    const d = deskCtx();
    const first = await ask(d, { phone: GUEST });
    const second = await ask(d, { phone: OTHER });
    expect(second).toMatchObject({ result: "handover", handover: true });
    expect(second.escalation_id).not.toBe(first.escalation_id);
  });

  test.each([
    ["no booking code", { phone: GUEST }],
    ["a booking code", { phone: GUEST, booking_code: "NOD-0003" }],
    ["no number", {}],
  ])("a request that ran out does not block the next one (%s)", async (_, who) => {
    const d = deskCtx();
    const first = await ask(d, who);
    expire(d, first.escalation_id);
    const again = await ask(d, who);
    expect(again).toMatchObject({ result: "handover", handover: true });
    expect(again.escalation_id).not.toBe(first.escalation_id);
  });

  test("while the first one waits, the same guest's repeat is a duplicate, whatever the words", async () => {
    const d = deskCtx();
    const first = await ask(d, { phone: GUEST });
    expect(await ask(d, { phone: GUEST })).toMatchObject({ result: "duplicate", escalation_id: first.escalation_id });
    expect(await ask(d, { phone: GUEST, guest_text: "Manager!" })).toMatchObject({ result: "duplicate", escalation_id: first.escalation_id });
  });

  test("a safety report that ran out does not silence a new one from the same place", async () => {
    const d = deskCtx();
    const smoke = { type: "safety", location: "lobby", issue: "smoke", ask_en: "Smoke in the lobby", guest_text: "Smoke!", phone: GUEST };
    const first = await ask(d, smoke);
    expire(d, first.escalation_id);
    expect(await ask(d, smoke)).toMatchObject({ result: "safety", handover: true });
  });

  test("a request kept for office hours still blocks its repeat: the manager will answer that one", async () => {
    const d = deskCtx();
    const e = d.ctx.store.open({ type: "refund", priority: "P2", dedupe_key: "refund:nod-0002" });
    d.ctx.store.move(e.id, "sent");
    d.ctx.store.move(e.id, "expired", { outcome: "stay_open_until_office_hours" });
    expect(d.ctx.store.openList()).toHaveLength(1);
  });

  test("a manager can still decide the request that ran out", async () => {
    const d = deskCtx();
    const first = await ask(d, { phone: GUEST });
    expire(d, first.escalation_id);
    expect(d.ctx.store.decidable().map((e) => e.id)).toEqual([first.escalation_id]);
  });

  test("the stored key holds neither the number nor the guest's words", async () => {
    const d = deskCtx();
    const { dedupe_key } = d.ctx.store.get(String((await ask(d, { phone: GUEST })).escalation_id))!;
    expect(dedupe_key).toMatch(/^human_request:[0-9a-f]{64}$/);
  });

  test("the sender changes the key of a request for a person only", () => {
    const fields = { question_en: "Is there a gym?" };
    expect(dedupeKey({ type: "unknown_question", fields, sender: "a" })).toBe(dedupeKey({ type: "unknown_question", fields, sender: "b" }));
  });
});
