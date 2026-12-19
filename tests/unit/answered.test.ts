import { describe, expect, test } from "vitest";
import { decideByLink, optionsFor } from "@/src/escalation/decide";
import { signLink } from "@/src/escalation/links";
import { runFunction } from "@/src/kipps/functions";
import { callsSince } from "@/src/live/calls";
import { deskCtx, ENV, FAQ, GUEST, PRIMARY } from "./kipps-fixture";

// X2a (KJ26, D80): after a manager decides, the guest's next request_action or answer_lookup for the same booking carries the
// decision in `reply`, once, and names the request in `answered_request` (kept in function_calls.answered for the live reader).

const LATE = { booking_code: "NOD-0001", type: "late_checkout", until_time: "14:00", guest_lang: "en", ask_en: "late checkout", tried: "none", phone: GUEST };

async function decided(lang = "en") {
  const d = deskCtx();
  const r = await runFunction(d.ctx, "request_action", { ...LATE, guest_lang: lang });
  expect(r.body.result).toBe("sent_to_manager");
  await r.later?.();
  const id = String(r.body.escalation_id);
  const token = signLink({ escalation_id: id, manager_id: PRIMARY.id }, { secret: ENV.NOD_LINK_SECRET!, ttlMin: 120, now: d.ctx.now() }).token;
  const done = decideByLink(d.ctx, token, { outcome: "declined", reason: optionsFor(d.ctx, d.ctx.store.get(id)!).reasons[0] });
  expect(done.ok).toBe(true);
  if (done.ok) await done.later();
  d.clock.t += 60_000;
  return { d, id };
}

describe("the decision goes back through a function Kipps delivers", () => {
  test("the same request again = the decision, no second request; once only", async () => {
    const { d, id } = await decided();
    const opened = d.ctx.store.openList().length;
    const r = await runFunction(d.ctx, "request_action", LATE);
    expect(r.body).toMatchObject({ result: "answered", status: "answered", answered_request: id, escalation_id: id, outcome: "declined" });
    expect(String(r.body.reply)).toBe(String(r.body.message_hint));
    expect(String(r.body.reply).length).toBeGreaterThan(0);
    expect(d.ctx.store.openList().length).toBe(opened);
    expect(callsSince(d.ctx.db, "2000-01-01").at(-1)).toMatchObject({ fn: "request_action", answered: id });

    const again = await runFunction(d.ctx, "request_action", LATE);
    expect(again.body.answered_request).toBeUndefined();
    expect(callsSince(d.ctx.db, "2000-01-01").at(-1)!.answered).toBeNull();
  });

  test("another request carries the decision in front of its own reply", async () => {
    const { d, id } = await decided();
    const r = await runFunction(d.ctx, "request_action", { booking_code: "NOD-0001", type: "human_request", reason: "talk", guest_lang: "en", phone: GUEST });
    expect(r.body.answered_request).toBe(id);
    expect(r.body.escalation_id).not.toBe(id);
    const lines = String(r.body.reply).split("\n");
    expect(lines.length).toBeGreaterThan(1);
    expect(d.ctx.log.list().filter((e) => e.kind === "guest.answered" && e.ref === id)).toHaveLength(1);
  });

  test("answer_lookup with the booking carries it too, in the guest's language", async () => {
    const { d, id } = await decided("hi");
    const r = await runFunction(d.ctx, "answer_lookup", { question_en: FAQ[0].question_en, topic: FAQ[0].topic, booking_code: "nod-0001" });
    expect(r.body).toMatchObject({ found: true, answer_en: FAQ[0].answer_en, answered_request: id });
    expect(String(r.body.reply)).toMatch(/[\u0900-\u097F]/);
  });

  test("before the decision nothing rides along, and check_status names the request only once it is decided", async () => {
    const d = deskCtx();
    const r = await runFunction(d.ctx, "request_action", LATE);
    await r.later?.();
    const look = await runFunction(d.ctx, "answer_lookup", { question_en: "wifi password", booking_code: "NOD-0001" });
    expect(look.body.answered_request).toBeUndefined();
    const st = await runFunction(d.ctx, "check_status", { booking_code: "NOD-0001" });
    expect(st.body.answered_request).toBeUndefined();
    const { d: d2, id } = await decided();
    expect((await runFunction(d2.ctx, "check_status", { booking_code: "NOD-0001" })).body.answered_request).toBe(id);
  });
});
