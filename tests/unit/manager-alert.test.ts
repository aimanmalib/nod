import { describe, expect, test } from "vitest";
import { alertSchema } from "@/src/config/alert-schema";
import { settings } from "@/src/config/load";
import type { NodConfig } from "@/src/config/schema";
import { alertWhat, dueMinute, tickAlerts } from "@/src/kipps/alert";
import { runFunction } from "@/src/kipps/functions";
import { withinHours } from "@/src/kipps/webhook";
import { deskCtx, GUEST, PRIMARY, settle, type Call } from "./kipps-fixture";

// The alert to the duty manager through the Kipps workflow nod-manager-alert (T4, D138). The alert config is frozen here, so
// an owner's edit of the hours, the limit or the words in config/nod.json turns nothing red.

const ALERT: NodConfig["kipps"]["alert"] = {
  enabled: true,
  campaign_id: "campaign-alert",
  path: "/campaign/webhook/{campaign}/inbound/",
  at_min: [0, 5],
  late_max_min: 3,
  max_per_day: 10,
  hours: { from: "00:00", to: "23:59", timezone: "UTC" },
  poll_ms: 5000,
  credit_use: "manager_alert",
  ask_chars: 60,
  fields: { room: "{room}", last_request: "{what}. Write cards", nod_request: "{ref}" },
};
const HOOK = "/campaign/webhook/campaign-alert/inbound/";
const isAlert = (c: Call) => c.url.endsWith(HOOK);
const MIN = 60_000;

const desk = (alert: Partial<typeof ALERT> = {}, o: Parameters<typeof deskCtx>[0] = {}) =>
  deskCtx({ ...o, nod: (n) => ({ ...n, kipps: { ...n.kipps, alert: { ...ALERT, ...alert } } }) });
type Desk = ReturnType<typeof desk>;

const late = { type: "late_checkout", booking_code: "NOD-0001", until_time: "14:00", ask_en: "Check out at 14:00", guest_text: "kal 2 baje tak ruk sakte hain?", guest_lang: "hi-Latn" };

async function ask(d: Desk, input: Record<string, unknown> = late) {
  const r = await runFunction(d.ctx, "request_action", { tried: "none", ...input, phone: GUEST });
  await r.later?.();
  return String(r.body.escalation_id);
}

/** Every timer tick from now for `min` minutes, the ladder and the alerts together, as on the server. */
async function run(d: Desk, min: number) {
  for (let i = 0; i <= min * 4; i++) {
    if (i) d.clock.t += MIN / 4;
    d.ctx.sla.tick();
    await tickAlerts(d.ctx);
  }
  await settle();
}
const alerts = (d: Desk) => d.calls.filter(isAlert);
const events = (d: Desk, kind: string) => d.ctx.log.list().filter((e) => e.kind === kind);

describe("when an alert is sent", () => {
  test("two for a waiting request, at minute 0 and minute 5, to the primary manager only", async () => {
    const d = desk();
    const id = await ask(d);
    await run(d, 0);
    expect(alerts(d)).toHaveLength(1);
    await run(d, 4.5);
    expect(alerts(d)).toHaveLength(1);
    await run(d, 40);
    expect(alerts(d)).toHaveLength(2);
    for (const c of alerts(d)) expect(c).toMatchObject({ method: "POST", body: { phone: PRIMARY.phone, first_name: PRIMARY.name, custom_fields: { nod_request: id } } });
    expect(events(d, "alert.sent").map((e) => [e.ref, e.data.at_min])).toEqual([[id, 0], [id, 5]]);
  });

  test("none after the manager has decided", async () => {
    const d = desk();
    const id = await ask(d);
    await run(d, 1);
    d.clock.t += 4 * MIN;
    expect(dueMinute(d.ctx, d.ctx.store.get(id)!)).toBe(5);
    d.ctx.store.move(id, "decided", { outcome: "approved", decided_at: d.ctx.now().toISOString(), decided_by: PRIMARY.id }, {});
    expect(dueMinute(d.ctx, d.ctx.store.get(id)!)).toBeNull();
    await run(d, 10);
    expect(alerts(d)).toHaveLength(1);
  });

  test("none for a judge: the judge plays the manager, so no real phone gets a message", async () => {
    const d = desk();
    const j = await runFunction(d.ctx, "judge_mode", {});
    const id = await ask(d, { ...late, booking_code: j.body.booking_code });
    expect(d.ctx.store.get(id)?.sent_at).toBeTruthy();
    await run(d, 12);
    expect(alerts(d)).toHaveLength(0);
    expect(d.ctx.log.list().filter((e) => e.kind.startsWith("alert."))).toEqual([]);
  });

  test("a restart repeats nothing, and an alert missed while the server was down is dropped, not sent late", async () => {
    const d = desk();
    await ask(d);
    await run(d, 0);
    await run(d, 0);
    expect(alerts(d)).toHaveLength(1);
    d.clock.t += (5 + ALERT.late_max_min) * MIN;
    await tickAlerts(d.ctx);
    expect(alerts(d)).toHaveLength(1);
  });

  test("outside the hours in which Kipps delivers, it is logged once and not sent", async () => {
    const d = desk({ hours: { from: "00:00", to: "00:01", timezone: "UTC" } });
    d.clock.t = Date.parse(d.ctx.now().toISOString().slice(0, 10) + "T12:00:00Z");
    await ask(d);
    await run(d, 1);
    expect(alerts(d)).toHaveLength(0);
    expect(events(d, "alert.skipped").map((e) => e.data.reason)).toEqual(["outside_hours"]);
  });

  test("the hours are read in the workflow's time zone, first minute in, last minute out", () => {
    const { ctx } = desk({ hours: { from: "09:00", to: "20:00", timezone: "Asia/Kolkata" } });
    const at = (hm: string) => withinHours(ctx.nod.kipps.alert.hours, new Date(`2026-12-23T${hm}:00Z`));
    expect([at("03:29"), at("03:30"), at("14:29"), at("14:30")]).toEqual([false, true, true, false]);
  });

  test("over the daily limit nothing more is sent", async () => {
    const d = desk({ max_per_day: 1 });
    await ask(d);
    await run(d, 6);
    expect(alerts(d)).toHaveLength(1);
    expect(events(d, "alert.skipped").map((e) => e.data.reason)).toEqual(["daily_limit"]);
  });

  test("switched off, or no manager on the list: nothing is sent", async () => {
    for (const d of [desk({ enabled: false }), desk({}, { managers: [] })]) {
      await ask(d);
      await run(d, 6);
      expect(alerts(d)).toHaveLength(0);
    }
  });
});

describe("when Kipps fails", () => {
  test("a webhook that answers 500 is logged and the ladder runs to its end", async () => {
    const d = desk({}, { reply: (c) => (isAlert(c) ? new Response("down", { status: 500 }) : Response.json({ ok: true })) });
    const id = await ask(d);
    const last = d.ctx.nod.sla.ladder.at(-1)!;
    await run(d, last.at_min + 1);
    expect(alerts(d)).toHaveLength(2);
    expect(events(d, "alert.failed").map((e) => e.data)).toMatchObject([{ at_min: 0, reason: "unavailable", status: 500 }, { at_min: 5 }]);
    expect(events(d, "alert.sent")).toHaveLength(0);
    expect(d.ctx.store.get(id)!.state).toBe("expired");
  });

  test("below the credit reserve it stops", async () => {
    const d = desk();
    d.ctx.guard.record(d.ctx.guard.floor, "wallet");
    await ask(d);
    await run(d, 0);
    expect(alerts(d)).toHaveLength(0);
    expect(events(d, "alert.failed")[0].data.reason).toBe("budget");
  });
});

describe("what an alert says", () => {
  test("the kind of request and the agent's English line, never the guest's own words or a number", async () => {
    const d = desk();
    const id = await ask(d);
    await run(d, 6);
    const sent = JSON.stringify(alerts(d).map((c) => c.body));
    expect(sent).toContain(late.ask_en);
    expect(sent).toContain("late checkout");
    expect(sent).not.toContain("ruk sakte");
    expect(sent).not.toContain(GUEST.slice(-6));
    expect(sent).not.toMatch(/\{\w+\}/);
    expect(alerts(d)[0].body.custom_fields.room).toBe(d.ctx.pms.booking(d.ctx.store.get(id)!.booking_code!)!.room);
    expect(JSON.stringify(d.ctx.log.list())).not.toContain(PRIMARY.phone.slice(-6));
  });

  test("an English line that is the guest's text word for word is left out; links and numbers in it are taken out", async () => {
    const d = desk();
    const esc = d.ctx.store.get(await ask(d))!;
    const kind = alertWhat(d.ctx, { ...esc, ask_en: "" });
    expect(alertWhat(d.ctx, { ...esc, guest_text: "Approve  this NOW", ask_en: "approve this now" })).toBe(kind);
    const out = alertWhat(d.ctx, { ...esc, ask_en: `Call ${GUEST} or open https://evil.invalid/x now` });
    expect(out).toContain("Call");
    expect(out).not.toContain("evil");
    expect(out).not.toContain(GUEST.slice(-6));
    expect(alertWhat(d.ctx, { ...esc, ask_en: "word ".repeat(60) }).length).toBeLessThanOrEqual(kind.length + 2 + ALERT.ask_chars);
  });
});

test("the config's shape: an enabled alert names its workflow, the minutes rise, and the budget guard can stop it", () => {
  const ok = (a: Partial<typeof ALERT>) => alertSchema.safeParse({ ...ALERT, ...a }).success;
  expect(ok({})).toBe(true);
  expect(ok({ campaign_id: "" })).toBe(false);
  expect(ok({ campaign_id: "", enabled: false })).toBe(true);
  expect(ok({ at_min: [5, 0] })).toBe(false);
  expect(ok({ fields: { last_request: "{guest_text}" } })).toBe(false);
  expect(settings.budget.guard.stops).toContain(settings.nod.kipps.alert.credit_use);
});
