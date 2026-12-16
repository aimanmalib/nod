import { describe, expect, test } from "vitest";
import { runFunction } from "@/src/kipps/functions";
import { STATUS_OF, withPrdNames } from "@/src/kipps/functions/prd";
import { deskCtx } from "./kipps-fixture";

// The answer names kipps/agent.md and kipps/functions.json use (PRD §5.2, D10): the agent's rule 5 reads `status`,
// `message_hint` and `eta_min`; request fields may come inside `details{}`. The functions' own names (D9) stay too.

const run = (ctx: ReturnType<typeof deskCtx>["ctx"], fn: string, body: unknown) => runFunction(ctx, fn, body);

describe("PRD §5.2 names", () => {
  test("request_action: fields inside details{}, guest_lang, status auto_done and message_hint = reply", async () => {
    const { ctx } = deskCtx();
    const r = await run(ctx, "request_action", { type: "late_checkout", booking_code: "NOD-0001", details: { until_time: "12:00" }, guest_lang: "hi", sentiment: "calm" });
    expect(r.body).toMatchObject({ ok: true, result: "done", status: "auto_done" });
    expect(r.body.message_hint).toBe(r.body.reply);
    expect(ctx.pms.booking("NOD-0001")?.checkout_time).toBe("12:00");
    expect(ctx.log.list().find((e) => e.kind === "desk.decided")?.data).toMatchObject({ sentiment: "calm" });
  });

  test("a flat field wins over the same name in details; needs_info keeps missing[]", async () => {
    const { ctx } = deskCtx();
    const r = await run(ctx, "request_action", { type: "late_checkout", booking_code: "NOD-0001", until_time: "12:00", details: { until_time: "18:00" } });
    expect(r.body).toMatchObject({ status: "auto_done" });
    expect((await run(ctx, "request_action", { type: "late_checkout", booking_code: "NOD-0002", details: {} })).body).toMatchObject({ status: "needs_info", missing: ["until_time"] });
  });

  test("sent to the manager → status sent_to_manager with eta_min; check_status → decision + message_hint", async () => {
    const { ctx } = deskCtx();
    const r = await run(ctx, "request_action", {
      type: "late_checkout", booking_code: "NOD-0001", details: { until_time: "14:00" }, guest_lang: "en", ask_en: "Stay until 14:00", tried: "none",
    });
    expect(r.body).toMatchObject({ status: "sent_to_manager", result: "sent_to_manager" });
    expect(typeof r.body.eta_min).toBe("number");
    const s = await run(ctx, "check_status", { escalation_id: r.body.escalation_id });
    expect(s.body).toMatchObject({ found: true, decision: null, handover: false });
    expect(s.body.message_hint).toBe(s.body.reply);
  });

  test("safety and handover answers read as sent_to_manager; every engine hint has a status", () => {
    for (const result of ["sent_to_manager", "handover", "safety"]) expect(withPrdNames("request_action", { result }).status).toBe("sent_to_manager");
    for (const hint of ["auto_done", "needs_info", "sent_to_manager", "refused", "duplicate", "busy", "handover", "safety"])
      expect(Object.keys(STATUS_OF).includes(hint) || Object.values(STATUS_OF).includes(hint)).toBe(true);
    expect(withPrdNames("lookup_booking", { found: false })).not.toHaveProperty("status");
  });

  test("lookup_booking first_name, answer_lookup source, judge_mode takes a name", async () => {
    const { ctx } = deskCtx();
    const hit = await run(ctx, "lookup_booking", { booking_code: "NOD-0002", last_name: "bravo kumar" });
    const b = hit.body.booking as { first_name: string; guest_name: string };
    expect(b.guest_name.startsWith(b.first_name)).toBe(true);
    expect((await run(ctx, "answer_lookup", { question_en: "x", topic: ctx.policy.property.faq[0].topic })).body).toMatchObject({ found: true, source: "faq", clause: null });
    const j = await run(ctx, "judge_mode", { name: "Asha" });
    expect(ctx.pms.booking(j.body.booking_code as string)?.guest_name).toBe("Asha");
    expect(j.body.message_hint).toBe(j.body.reply);
  });
});
