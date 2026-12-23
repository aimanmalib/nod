import { describe, expect, it } from "vitest";
import { decide, dedupeKey, policyConfig } from "@/src/policy/engine";
import { HourWindow, HOUR_MS } from "@/src/policy/rate";
import { minutes } from "@/src/policy/rules";
import { escalationTypes } from "@/src/config/schema";
import { settings } from "@/src/config/load";
import { ask, facts, fixture, quiet } from "./policy-fixture";

// The gates in front of the rules (busy, needs_info, duplicate), priorities and hints, the hour window,
// and the same boundaries read from the live config/, so an owner's edit to a threshold moves the decision with it.

const cfg = fixture();

describe("rate limits", () => {
  it("the 20th request of a booking in an hour passes, the 21st is busy (429)", () => {
    expect(decide(ask("fee_waiver"), facts(), { booking_last_hour: 19, functions_last_hour: 19 }, cfg).kind).toBe("auto");
    const d = decide(ask("fee_waiver"), facts(), { booking_last_hour: 20, functions_last_hour: 20 }, cfg);
    expect(d).toEqual({ kind: "busy", status: 429, scope: "booking", hint: "busy" });
  });

  it("the 601st function call in an hour is busy for everyone", () => {
    expect(decide(ask("refund"), facts(), { booking_last_hour: 0, functions_last_hour: 599 }, cfg).kind).toBe("manager");
    const d = decide(ask("refund"), facts(), { booking_last_hour: 0, functions_last_hour: 600 }, cfg);
    expect(d.kind === "busy" && d.scope).toBe("global");
  });

  it("safety and a request for a person are never turned away as busy", () => {
    const flood = { booking_last_hour: 999, functions_last_hour: 9999 };
    expect(decide(ask("safety"), facts(), flood, cfg).kind).toBe("manager");
    expect(decide(ask("human_request"), facts(), flood, cfg).kind).toBe("manager");
  });

  it("the hour window counts calls before now and forgets them after an hour", () => {
    const w = new HourWindow();
    for (let i = 0; i < 3; i++) w.hit("NOD-1001", i);
    w.hit("NOD-1002", 3);
    expect(w.load("NOD-1001", 10)).toEqual({ booking_last_hour: 3, functions_last_hour: 4 });
    expect(w.load(undefined, 10).booking_last_hour).toBe(0);
    expect(w.load("NOD-1001", HOUR_MS + 2)).toEqual({ booking_last_hour: 0, functions_last_hour: 1 });
  });
});

describe("completeness", () => {
  it("lists every required field that is missing or blank", () => {
    const d = decide({ type: "refund", fields: { booking_code: "NOD-1001", amount: " " } }, facts(), quiet, cfg);
    expect(d).toEqual({ kind: "needs_info", type: "refund", missing: ["amount", "currency", "reason"], hint: "needs_info" });
  });

  it("a time that is not HH:MM, or an amount that is not a number, counts as missing", () => {
    expect(decide(ask("late_checkout", { until_time: "after lunch" }), facts(), quiet, cfg)).toMatchObject({ kind: "needs_info", missing: ["until_time"] });
    expect(decide(ask("pickup", { arrival_time: "24:00" }), facts(), quiet, cfg)).toMatchObject({ kind: "needs_info", missing: ["arrival_time"] });
    expect(decide(ask("fee_waiver", { amount: "some" }), facts(), quiet, cfg)).toMatchObject({ kind: "needs_info", missing: ["amount"] });
  });

  it("every type's required list comes from config/escalation.json", () => {
    for (const type of escalationTypes) {
      const d = decide({ type, fields: {} }, facts(), quiet, cfg);
      const required = cfg.escalation.types[type].required;
      if (required.length === 0) expect(d.kind, type).not.toBe("needs_info");
      else expect(d.kind === "needs_info" && d.missing, type).toEqual(required);
    }
  });
});

describe("duplicates", () => {
  it("a second request of the same type for the same booking points at the open one", () => {
    const req = ask("refund");
    const d = decide(req, facts({ open: [{ id: "E-7", type: "refund", key: dedupeKey(req) }] }), quiet, cfg);
    expect(d).toEqual({ kind: "duplicate", type: "refund", of: "E-7", hint: "duplicate" });
  });

  it("another type, or another booking, is not a duplicate", () => {
    const open = [{ id: "E-7", type: "refund" as const, key: dedupeKey(ask("refund")) }];
    expect(decide(ask("complaint_compensation"), facts({ open }), quiet, cfg).kind).toBe("manager");
    expect(decide(ask("refund", { booking_code: "NOD-1002" }), facts({ open }), quiet, cfg).kind).toBe("manager");
  });

  it("the key ignores case and spaces around the booking code", () => {
    expect(dedupeKey(ask("refund", { booking_code: " nod-1001 " }))).toBe(dedupeKey(ask("refund")));
  });
});

describe("priority and hint", () => {
  it("takes the priority from config and raises it on the listed values", () => {
    expect(decide(ask("room_move", { desired_room_type: "deluxe", reason: "view" }), facts(), quiet, cfg)).toMatchObject({ priority: "P2" });
    expect(decide(ask("room_move", { desired_room_type: "deluxe", reason: "ac" }), facts(), quiet, cfg)).toMatchObject({ priority: "P1" });
    expect(decide(ask("complaint_compensation", { severity: "high" }), facts(), quiet, cfg)).toMatchObject({ priority: "P1" });
    expect(decide(ask("safety"), facts(), quiet, cfg)).toMatchObject({ priority: "P0" });
  });

  it("safety and a request for a person go to a person now, with their own hint", () => {
    expect(decide(ask("safety"), facts(), quiet, cfg)).toMatchObject({ hint: "safety", assign_human_now: true, offers: [] });
    expect(decide(ask("human_request"), facts(), quiet, cfg)).toMatchObject({ hint: "handover", assign_human_now: true });
    expect(decide(ask("refund"), facts(), quiet, cfg)).toMatchObject({ hint: "sent_to_manager", assign_human_now: false });
  });

  it("a manager decision carries the offers for its type from config", () => {
    const d = decide(ask("complaint_compensation"), facts(), quiet, cfg);
    expect(d.kind === "manager" && d.offers).toEqual(cfg.escalation.types.complaint_compensation.offers);
  });

  it("every hint the engine can give has a guest text in every language", () => {
    const hints = ["auto_done", "needs_info", "sent_to_manager", "refused", "duplicate", "busy", "handover", "safety"] as const;
    for (const [lang, l] of Object.entries(settings.lang)) for (const h of hints) expect(l.hint[h], `${lang}.${h}`).toBeTruthy();
  });

  it("the same input always gives the same decision", () => {
    const req = ask("late_checkout", { until_time: "15:00" });
    expect(decide(req, facts(), quiet, cfg)).toEqual(decide(req, facts(), quiet, cfg));
  });
});

describe("live config/ (whatever the owner has set)", () => {
  const live = policyConfig();
  const p = live.property.thresholds;
  const at = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

  it("fee waiver: the configured maximum is auto, one more is the manager's", () => {
    const max = p.fee_waiver.auto_max_amount;
    expect(decide(ask("fee_waiver", { amount: max }), facts(), quiet, live).kind).toBe("auto");
    expect(decide(ask("fee_waiver", { amount: max + 1 }), facts(), quiet, live).kind).toBe("manager");
  });

  it("late checkout: auto_until and manager_until are the edges", () => {
    const auto = minutes(p.late_checkout.auto_until);
    const mgr = minutes(p.late_checkout.manager_until);
    const calm = facts({ occupancy_tomorrow_pct: 0 });
    expect(decide(ask("late_checkout", { until_time: at(auto) }), calm, quiet, live).kind).toBe("auto");
    expect(decide(ask("late_checkout", { until_time: at(auto + 1) }), calm, quiet, live).kind).toBe("manager");
    expect(decide(ask("late_checkout", { until_time: at(mgr) }), calm, quiet, live).kind).toBe("manager");
    expect(decide(ask("late_checkout", { until_time: at(mgr + 1) }), calm, quiet, live).kind).toBe("refuse");
  });

  it("the active property is the one config/nod.json names, and its file is cited", () => {
    expect(live.propertyFile).toBe(`config/property.${settings.nod.property}.json`);
    expect(live.rateLimits).toEqual(settings.nod.rate_limits);
  });
});
