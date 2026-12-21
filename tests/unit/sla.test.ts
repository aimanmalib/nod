import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { settings } from "@/src/config/load";
import { Sla, ladderFor, minuteMs, type Fired } from "@/src/escalation/sla";
import { desk, okCard, req, T0 } from "./escalation-fixture";

// H4: each ladder step fires at its config minute ± 30 s, on a real clock and on the judge-mode fast clock; the timer survives
// a restart because the next due time lives in the database. Expected minutes are read from config/nod.json, not pinned here.

const cfg = settings.nod;
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

/**
 * Tick every `every` ms until `minutes` SLA minutes have passed; return what fired. The default step is a tenth of an SLA
 * minute (6 s real, 0.6 s fast) or sla.tick_ms when that is longer: coarser than the server, so the ± 30 s bound is harder to meet.
 */
function run(d: ReturnType<typeof desk>, minutes: number, fast: boolean, every = Math.max(cfg.sla.tick_ms, minuteMs(fast, cfg) / 10)): Fired[] {
  const end = d.clock.t + (minutes + 1) * minuteMs(fast, cfg);
  const out: Fired[] = [];
  while (d.clock.t <= end) {
    out.push(...d.sla.tick());
    d.clock.t += every;
  }
  return out;
}

const lastMinute = (ladder: { at_min: number }[]) => ladder[ladder.length - 1].at_min;

describe("SLA ladder (H4)", () => {
  for (const fast of [false, true]) {
    test(`${fast ? "fast" : "real"} clock: every step fires once, in order, within 30 SLA seconds of its minute`, () => {
      const d = desk();
      const e = d.store.open(req({ type: "late_checkout", priority: "P2", fast_clock: fast }));
      const sent = d.sla.send(e.id, okCard);
      const ladder = ladderFor("P2", cfg.sla);
      const fired = run(d, lastMinute(ladder), fast);
      expect(fired.map((f) => f.action)).toEqual(ladder.map((s) => s.action));
      const minute = minuteMs(fast, cfg);
      const slack = 30_000 * (minute / 60_000);
      for (const [i, f] of fired.entries()) {
        const want = Date.parse(sent.sent_at!) + ladder[i].at_min * minute;
        expect(Math.abs(Date.parse(f.fired_at) - want), f.action).toBeLessThanOrEqual(slack);
      }
      expect(run(d, 60, fast, 10_000)).toEqual([]);
    });
  }

  test("the ladder moves the state forward and the last step expires with the type's on_expire outcome", () => {
    const d = desk();
    const e = d.store.open(req({ type: "late_checkout", priority: "P2" }));
    d.sla.send(e.id, okCard);
    const fired = run(d, lastMinute(cfg.sla.ladder), false);
    const states = fired.map((f) => f.state);
    expect(states).toContain("reminded");
    expect(states).toContain("backup");
    const end = d.store.get(e.id)!;
    expect(end).toMatchObject({ state: "expired", outcome: settings.escalation.types.late_checkout.on_expire, next_due_at: null });
    expect(() => d.store.decide(e.id, { outcome: "approved", by: "m" })).toThrow(/cannot be decided/);
  });

  test("a refund that expires stays open: a manager can still decide it", () => {
    const d = desk();
    const e = d.store.open(req({ type: "refund", priority: "P2", dedupe_key: "refund:nod-0001" }));
    d.sla.send(e.id, okCard);
    run(d, lastMinute(cfg.sla.ladder), false);
    const end = d.store.get(e.id)!;
    expect(end.outcome).toMatch(/^stay_open/);
    expect(d.store.decide(e.id, { outcome: "approved", by: "mgr_primary", choice: "refund_full" }).state).toBe("decided");
  });

  test("a decision stops the ladder", () => {
    const d = desk();
    const e = d.store.open(req());
    d.sla.send(e.id, okCard);
    d.clock.t += (ladderFor("P1", cfg.sla)[0].at_min - 1) * 60_000;
    d.store.decide(e.id, { outcome: "approved", by: "mgr_primary", choice: "upgrade_free" });
    expect(run(d, 60, false, 10_000)).toEqual([]);
  });

  test("safety (P0) uses the short ladder; a call step with voice off is logged as skipped and does not expire", () => {
    const d = desk();
    d.sla = new Sla(d.store, { ...cfg, sla: { ...cfg.sla, voice_enabled: false } }, settings.escalation);
    const e = d.store.open(req({ type: "safety", priority: "P0", dedupe_key: "safety:lobby", booking_code: null }));
    d.sla.send(e.id, okCard);
    const fired = run(d, lastMinute(cfg.sla.ladder_p0) + 30, false);
    expect(fired.map((f) => f.action)).toEqual(cfg.sla.ladder_p0.map((s) => s.action));
    const call = d.log.list().find((x) => x.kind === "escalation.ladder" && x.data.action === "voice_call");
    expect(call?.data.skipped).toBe(true);
    expect(d.store.get(e.id)!.state).not.toBe("expired");
  });

  test("with voice on, the call step moves the request to voice", () => {
    const d = desk();
    const sla = new Sla(d.store, { ...cfg, sla: { ...cfg.sla, voice_enabled: true } }, settings.escalation);
    const e = d.store.open(req());
    sla.send(e.id, okCard);
    const at = ladderFor("P1", cfg.sla).find((s) => s.action === "voice_call")!.at_min;
    d.clock.t += at * 60_000;
    expect(sla.tick().map((f) => f.state)).toContain("voice");
  });

  test("a container restart loses no timer: steps due while it was down fire once on the first tick, later ones wait", () => {
    const dir = mkdtempSync(join(tmpdir(), "nod-sla-"));
    dirs.push(dir);
    const path = join(dir, "nod.db");
    const clock = { t: T0 };
    const before = desk(path, clock);
    const e = before.store.open(req());
    before.sla.send(e.id, okCard);
    before.db.close();

    const ladder = ladderFor("P1", cfg.sla);
    const downFor = ladder[ladder.length - 2].at_min - 1; // down until just before the second-to-last step
    clock.t += downFor * 60_000;
    const after = desk(path, clock);
    after.sla.start();
    after.sla.stop();
    const fired = after.log.list().filter((x) => x.ref === e.id && x.kind !== "escalation.draft" && x.kind !== "escalation.sent");
    const due = ladder.filter((s) => s.at_min <= downFor);
    expect(fired.map((x) => x.data.action)).toEqual(due.map((s) => s.action));
    expect(after.sla.tick()).toEqual([]);
    clock.t += 60_000;
    expect(after.sla.tick().map((f) => f.action)).toEqual([ladder[ladder.length - 2].action]);
    after.db.close();
  });

  test("an effect that fails is logged, and the ladder carries on", async () => {
    const d = desk();
    const sla = new Sla(d.store, cfg, settings.escalation, () => {
      throw new Error("send-template refused");
    });
    const e = d.store.open(req());
    sla.send(e.id, okCard);
    d.clock.t += ladderFor("P1", cfg.sla)[0].at_min * 60_000;
    expect(sla.tick()).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(d.log.list().some((x) => x.kind === "escalation.effect_failed" && x.ref === e.id)).toBe(true);
  });
});
