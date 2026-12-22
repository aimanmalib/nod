import { describe, expect, test } from "vitest";
import { settings } from "@/src/config/load";
import { crossCheck } from "@/src/config/checks";
import { decideByLink } from "@/src/escalation/decide";
import { stepDueAt } from "@/src/escalation/sla";
import { runFunction } from "@/src/kipps/functions";
import { fill } from "@/src/kipps/texts";
import { deskCtx, GUEST, phone } from "./kipps-fixture";

// D133. A judge who asked for a person, or typed a safety word, was handed over like a guest: the agent stopped replying and nobody
// came. And a judge's request ran out after 3 real minutes. Minutes and texts are read from config, so an owner's edit stays green.

type Desk = ReturnType<typeof deskCtx>;
const run = async (d: Desk, fn: string, body: Record<string, unknown>) => (await runFunction(d.ctx, fn, body)).body;
const PERSON = { type: "human_request", ask_en: "Wants to talk to a person", tried: "none", lang: "en", guest_text: "I want to talk to a person" };
const SMOKE = { type: "safety", location: "lobby", issue: "smoke", ask_en: "Smoke in the lobby", tried: "none", lang: "en", guest_text: "Smoke!" };
const LATE = { type: "late_checkout", until_time: "15:00", ask_en: "Late checkout", tried: "none", lang: "en" };
const stay = async (d: Desk) => String((await run(d, "judge_mode", { lang: "en", phone: GUEST })).booking_code);

describe("a judge who asks for a person keeps the agent", () => {
  for (const [name, ask] of [["a person", PERSON], ["safety", SMOKE]] as const)
    for (const withCode of [true, false])
      test(`${name}, ${withCode ? "with the stay's code" : "known by the number only"}: handover false, the agent says it stays`, async () => {
        const d = deskCtx();
        const code = await stay(d);
        const r = await run(d, "request_action", { ...ask, phone: GUEST, ...(withCode ? { booking_code: code } : {}) });
        expect(r.handover).toBe(false);
        expect(r.reply).toContain(d.ctx.langs.en.judge.stays_here);
        expect(r.reply).not.toContain(d.ctx.langs.en.hint.handover);
        expect(r.reply).not.toContain(d.ctx.langs.en.hint.safety.split("{")[0].trim());
        expect(String(r.reply).split("\n").at(-1)).toContain(String(r.decision_link));
        expect(d.ctx.store.get(String(r.escalation_id))?.booking_code).toBe(code);
        if (ask === SMOKE) expect(String(r.reply).startsWith(d.ctx.policy.property.emergency.front_desk)).toBe(true);
        if (ask === SMOKE) expect(r.reply).toContain(d.ctx.policy.property.emergency.national_line);
        await new Promise((ok) => setTimeout(ok, 0));
        expect(d.calls, "no message to a real manager").toHaveLength(0);
      });

  test.each(Object.keys(settings.lang))("the sentence comes from the %s file", async (lang) => {
    const d = deskCtx();
    await stay(d);
    expect((await run(d, "request_action", { ...PERSON, phone: GUEST, lang })).reply).toContain(settings.lang[lang].judge.stays_here);
  });

  test("a real guest is still handed over: with a booking, by number only, and next to a judge", async () => {
    const d = deskCtx();
    await stay(d);
    for (const who of [{ booking_code: "NOD-0001", phone: phone("43") }, { phone: phone("44") }, {}])
      for (const ask of [PERSON, SMOKE]) {
        const r = await run(d, "request_action", { ...ask, ...who, ...(ask === SMOKE ? { location: `lobby ${JSON.stringify(who).length}` } : {}) });
        expect(r).toMatchObject({ handover: true });
        expect(r.reply).not.toContain(d.ctx.langs.en.judge.stays_here);
        expect(r.judge_stay).toBeUndefined();
      }
  });

  test("a judge who takes the request over as the manager keeps the agent too", async () => {
    const d = deskCtx();
    const code = await stay(d);
    const r = await run(d, "request_action", { ...LATE, booking_code: code, phone: GUEST });
    expect(decideByLink(d.ctx, String(r.decision_link).split("/d/")[1], { outcome: "taken_over" })).toMatchObject({ ok: true });
    expect(await run(d, "check_status", { escalation_id: r.escalation_id, lang: "en" })).toMatchObject({ outcome: "taken_over", handover: false, reply: d.ctx.langs.en.judge.stays_here });
  });

  test("asking again after it ran out says «I stay here» once", async () => {
    const d = deskCtx();
    await stay(d);
    const first = await run(d, "request_action", { ...PERSON, phone: GUEST });
    d.ctx.store.move(String(first.escalation_id), "expired", { outcome: "stay_open_with_person", next_due_at: null });
    const again = await run(d, "request_action", { ...PERSON, phone: GUEST });
    expect(again).toMatchObject({ result: "handover", handover: false });
    expect(String(again.reply).split(d.ctx.langs.en.judge.stays_here)).toHaveLength(2);
  });
});

describe("a judge has judge.expire_real_min real minutes", () => {
  const MIN = 60_000;
  const open = async (d: Desk, who: Record<string, unknown>) => {
    const r = await run(d, "request_action", { ...LATE, ...who });
    return { r, esc: d.ctx.store.get(String(r.escalation_id))! };
  };

  test("the steps before it run on the fast clock; the request runs out at the config minute, not before", async () => {
    const d = deskCtx();
    const { esc } = await open(d, { booking_code: await stay(d), phone: GUEST });
    const { ladder } = d.ctx.nod.sla;
    const steps = ladder.filter((s) => s.action !== "expire");
    const wait = d.ctx.nod.judge.expire_real_min * MIN;
    d.clock.t += steps.at(-1)!.at_min * d.ctx.nod.fast_clock.real_ms_per_minute;
    expect(d.ctx.sla.tick().map((f) => f.action)).toEqual(steps.map((s) => s.action));
    d.clock.t = Date.parse(esc.sent_at!) + wait - 1000;
    expect(d.ctx.sla.tick()).toEqual([]);
    expect(d.ctx.store.decidable().map((e) => e.id)).toContain(esc.id);
    d.clock.t += 1000;
    expect(d.ctx.sla.tick().map((f) => f.action)).toEqual(["expire"]);
    expect(d.ctx.store.get(esc.id)!.state).toBe("expired");
  });

  test("a guest's request keeps the ladder's own minute", async () => {
    const d = deskCtx();
    const { esc } = await open(d, { booking_code: "NOD-0002", phone: phone("43"), type: "refund", amount: "2500", currency: "INR", reason: "tour cancelled" });
    const end = d.ctx.nod.sla.ladder.at(-1)!;
    expect(end.action).toBe("expire");
    expect(stepDueAt(esc, esc.sent_at!, end, d.ctx.nod)).toBe(new Date(Date.parse(esc.sent_at!) + end.at_min * MIN).toISOString());
  });

  test("the judge's line names the minutes; a safety request, which never runs out, does not", async () => {
    const d = deskCtx();
    const code = await stay(d);
    const within = fill(d.ctx.langs.en.judge.decide_within, { minutes: d.ctx.nod.judge.expire_real_min });
    expect(within).toContain(String(d.ctx.nod.judge.expire_real_min));
    const { r } = await open(d, { booking_code: code, phone: GUEST });
    expect(String(r.reply).split("\n").at(-1)).toContain(within);
    expect((await run(d, "request_action", { ...SMOKE, phone: GUEST })).reply).not.toContain(within);
  });

  test("a value that ends before the ladder's other steps is refused", () => {
    const nod = { ...settings.nod, judge: { ...settings.nod.judge, fast_clock: false, expire_real_min: 5 } };
    const { properties, escalation, budget, lang } = settings as unknown as Parameters<typeof crossCheck>[0];
    expect(crossCheck({ nod, properties, escalation, budget, lang }).join()).toMatch(/judge\.expire_real_min/);
  });
});
