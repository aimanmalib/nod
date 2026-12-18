import { describe, expect, test } from "vitest";
import { ladderFor } from "@/src/escalation/sla";
import { authorized } from "@/src/kipps/auth";
import { runFunction } from "@/src/kipps/functions";
import { guestTemplate } from "@/src/kipps/texts";
import { BACKUP, deskCtx, ENV, GUEST, PRIMARY, settle } from "./kipps-fixture";

// The SLA ladder wired to Kipps (P6 → P7): each fired step sends what config/nod.json sla says, to the people allowed to get it.
// Minutes come from the live config, so an owner's ladder edit moves the test with it.

const refund = (extra: Record<string, unknown> = {}) => ({
  type: "refund",
  booking_code: "NOD-0002",
  amount: "2500",
  currency: "INR",
  reason: "tour cancelled",
  ask_en: "Refund the cancelled tour",
  ...extra,
});

async function runLadder(lang: string, extra: Record<string, unknown> = {}) {
  const d = deskCtx();
  const r = await runFunction(d.ctx, "request_action", refund({ lang, phone: GUEST, ...extra }));
  await r.later?.();
  const esc = d.ctx.store.get(String(r.body.escalation_id))!;
  const ladder = ladderFor(esc.priority, d.ctx.nod.sla);
  const minute = esc.fast_clock ? d.ctx.nod.fast_clock.real_ms_per_minute : 60_000;
  d.clock.t += ladder[ladder.length - 1].at_min * minute;
  const fired = d.ctx.sla.tick();
  await settle();
  return { ...d, esc, ladder, fired };
}

describe("SLA effects", () => {
  test("every step sends its message: cards to the primary and backup, guest updates on the guest's template", async () => {
    const { calls, ladder, fired, ctx } = await runLadder("hi");
    expect(fired.map((f) => f.action)).toEqual(ladder.map((s) => s.action));
    const to = (n: string) => calls.filter((c) => c.body.to === n);
    const count = (a: string) => ladder.filter((s) => s.action === a).length;
    expect(to(PRIMARY.phone)).toHaveLength(1 + count("remind_primary"));
    expect(to(BACKUP.phone)).toHaveLength(count("notify_backup"));
    const guest = to(GUEST);
    expect(guest).toHaveLength(count("update_guest") + count("expire"));
    expect(guest.every((c) => c.body.template_name === guestTemplate(ctx.nod.kipps, "hi"))).toBe(true);
    // The notice carries the request id only (D44); the guest's reply gets the update through check_status, in Hindi.
    expect(guest.every((c) => c.body.parameters.body.length === 1)).toBe(true);
    expect(String((await runFunction(ctx, "check_status", { escalation_id: guest[0].body.parameters.body[0] })).body.reply)).toMatch(/[\u0900-\u097F]/);
  });

  test("Hinglish gets the fallback template (D-N14)", async () => {
    const { calls, ctx } = await runLadder("hi-Latn");
    const guest = calls.filter((c) => c.body.to === GUEST);
    expect(guest.length).toBeGreaterThan(0);
    expect(guest.every((c) => c.body.template_name === guestTemplate(ctx.nod.kipps, ctx.nod.kipps.template_lang_fallback))).toBe(true);
  });

  test("a Tamil guest (ta) is told from config/lang/ta.json, on the Tamil template when ta has one", async () => {
    const { calls, ctx } = await runLadder("ta");
    expect(ctx.langs.ta).toBeDefined();
    const guest = calls.filter((c) => c.body.to === GUEST);
    expect(guest.length).toBeGreaterThan(0);
    expect(guest.every((c) => c.body.template_name === guestTemplate(ctx.nod.kipps, "ta"))).toBe(true);
    expect(String((await runFunction(ctx, "check_status", { escalation_id: guest[0].body.parameters.body[0] })).body.reply)).toMatch(/[\u0B80-\u0BFF]/);
  });

  test("a Tamil guest's first answer comes from the Tamil file", async () => {
    const d = deskCtx();
    const r = await runFunction(d.ctx, "request_action", refund({ guest_lang: "ta", phone: GUEST }));
    const head = d.ctx.langs.ta.hint.sent_to_manager.split("{")[0];
    expect(String(r.body.message_hint).startsWith(head)).toBe(true);
    expect(String(r.body.message_hint)).not.toContain("{");
  });

  test("no guest number → the update is logged as skipped, nothing is sent to anyone else", async () => {
    const { calls, ctx } = await runLadder("en", { phone: "" });
    expect(calls.every((c) => c.body.to === PRIMARY.phone || c.body.to === BACKUP.phone)).toBe(true);
    expect(ctx.log.list().some((e) => e.kind === "kipps.guest_update_skipped")).toBe(true);
  });

  test("judge mode: no card to a real manager; the guest updates still reach the judge", async () => {
    const d = deskCtx();
    const j = await runFunction(d.ctx, "judge_mode", {});
    const r = await runFunction(d.ctx, "request_action", refund({ booking_code: j.body.booking_code, phone: GUEST }));
    const esc = d.ctx.store.get(String(r.body.escalation_id))!;
    const ladder = ladderFor(esc.priority, d.ctx.nod.sla);
    d.clock.t += ladder[ladder.length - 1].at_min * (esc.fast_clock ? d.ctx.nod.fast_clock.real_ms_per_minute : 60_000);
    d.ctx.sla.tick();
    await settle();
    expect(d.calls.every((c) => c.body.to === GUEST)).toBe(true);
    expect(d.ctx.log.list().filter((e) => e.kind === "kipps.card_skipped").length).toBeGreaterThan(0);
  });
});

describe("function secret", () => {
  const env = { NOD_FN_SECRET: ENV.NOD_FN_SECRET } as unknown as NodeJS.ProcessEnv;
  test("path secret must match; a short or missing secret refuses everyone", () => {
    expect(authorized(ENV.NOD_FN_SECRET!, null, env)).toBe(true);
    expect(authorized(`${ENV.NOD_FN_SECRET}x`, null, env)).toBe(false);
    expect(authorized("", null, env)).toBe(false);
    expect(authorized("short", null, { NOD_FN_SECRET: "short" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(authorized("anything", null, {} as NodeJS.ProcessEnv)).toBe(false);
  });

  test("X-Nod-Key: checked when sent, required when NOD_FN_KEY is set", () => {
    const keyed = { ...env, NOD_FN_KEY: "header-key-for-tests" } as unknown as NodeJS.ProcessEnv;
    expect(authorized(ENV.NOD_FN_SECRET!, ENV.NOD_FN_SECRET!, env)).toBe(true);
    expect(authorized(ENV.NOD_FN_SECRET!, "wrong", env)).toBe(false);
    expect(authorized(ENV.NOD_FN_SECRET!, null, keyed)).toBe(false);
    expect(authorized(ENV.NOD_FN_SECRET!, "header-key-for-tests", keyed)).toBe(true);
  });
});
