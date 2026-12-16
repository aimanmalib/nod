import { describe, expect, it } from "vitest";
import { decide } from "@/src/policy/engine";
import type { Decision, Facts, Request } from "@/src/policy/types";
import { ask, facts, fixture, quiet } from "./policy-fixture";

// One table per request type. Each row sits on, just inside or just outside a boundary of the frozen fixture
// (12:00, 16:00, ₹300, 06:00–23:00, 3 nights, 80 % occupancy, early check-in from 12:00). Expected: kind, reason, threshold.

const cfg = fixture();
const run = (req: Request, f: Facts = facts()) => decide(req, f, quiet, cfg);
type Row = [string, Request, Facts, Decision["kind"], string, string?];
const table = (rows: Row[]) =>
  it.each(rows)("%s", (_name, req, f, kind, reason, threshold) => {
    const d = run(req, f);
    expect(d.kind).toBe(kind);
    if ("reason" in d) {
      expect(d.reason).toBe(reason);
      if (threshold) expect(d.clause.threshold).toBe(threshold);
      expect(d.clause.file).toBe("config/property.udaipur.json");
      expect(d.clause.clause).toBe(`clauses.${req.type}`);
      expect(d.clause.text.length).toBeGreaterThan(0);
    }
  });

const LC = "thresholds.late_checkout";
describe("late checkout", () => {
  table([
    ["11:00 is the normal checkout", ask("late_checkout", { until_time: "11:00" }), facts(), "auto", "within_checkout_time"],
    ["12:00 sharp, tomorrow 79 % full: free", ask("late_checkout", { until_time: "12:00" }), facts({ occupancy_tomorrow_pct: 79 }), "auto", "within_auto_until", `${LC}.auto_until`],
    ["12:00 sharp, tomorrow 80 % full: manager", ask("late_checkout", { until_time: "12:00" }), facts({ occupancy_tomorrow_pct: 80 }), "manager", "occupancy_high", `${LC}.auto_occupancy_below_pct`],
    ["12:00, occupancy unknown: manager", ask("late_checkout"), facts({ occupancy_tomorrow_pct: undefined }), "manager", "occupancy_unknown"],
    ["12:01: manager", ask("late_checkout", { until_time: "12:01" }), facts({ occupancy_tomorrow_pct: 0 }), "manager", "after_auto_until", `${LC}.auto_until`],
    ["16:00 sharp: still manager", ask("late_checkout", { until_time: "16:00" }), facts(), "manager", "after_auto_until"],
    ["16:01: a full night, not the desk's call", ask("late_checkout", { until_time: "16:01" }), facts(), "refuse", "charged_as_full_night", `${LC}.manager_until`],
  ]);

  it("suggests a free late checkout from 3 nights, half rate below", () => {
    const two = run(ask("late_checkout", { until_time: "15:00" }), facts());
    const three = run(ask("late_checkout", { until_time: "15:00" }), facts({ booking: { code: "NOD-1001", room: "204", room_type: "standard", nights: 3 } }));
    expect(two.kind === "manager" && two.suggest).toBe("late_checkout_half");
    expect(three.kind === "manager" && three.suggest).toBe("late_checkout_free");
  });

  it("after 16:00 names the full night rate of the guest's room", () => {
    const d = run(ask("late_checkout", { until_time: "18:00" }));
    expect(d.kind === "refuse" && d.detail).toEqual({ charge: 3000 });
  });
});

const roomFacts = (free: string[], type = "standard") => facts({ free_clean_rooms: { [type]: free } });
describe("room move", () => {
  table([
    ["same type free: moved at once", ask("room_move"), roomFacts(["105"]), "auto", "same_type_free"],
    ["only the guest's own room is listed: manager", ask("room_move"), roomFacts(["204"]), "manager", "no_same_type_free"],
    ["no same type free: manager", ask("room_move"), roomFacts([]), "manager", "no_same_type_free"],
    ["upgrade asked: manager", ask("room_move", { desired_room_type: "deluxe" }), roomFacts(["201"], "deluxe"), "manager", "different_room_type"],
    ["rooms unknown: manager", ask("room_move"), facts({ free_clean_rooms: undefined }), "manager", "rooms_unknown"],
  ]);

  it("names the free room", () => {
    const d = run(ask("room_move"), roomFacts(["105", "106"]));
    expect(d.kind === "auto" && d.detail).toEqual({ room: "105" });
  });

  it("suggests a free upgrade when the room is at fault (AC, water, leak), half price otherwise", () => {
    const ac = run(ask("room_move", { reason: "ac", desired_room_type: "deluxe" }));
    const view = run(ask("room_move", { reason: "view", desired_room_type: "deluxe" }));
    expect(ac.kind === "manager" && ac.suggest).toBe("upgrade_free");
    expect(view.kind === "manager" && view.suggest).toBe("upgrade_half");
  });
});

const FW = "thresholds.fee_waiver";
describe("fee waiver", () => {
  table([
    ["₹300 first time: waived", ask("fee_waiver", { amount: 300 }), facts(), "auto", "within_auto_max", `${FW}.auto_max_amount`],
    ["₹300 as text with symbol: waived", ask("fee_waiver", { amount: "₹300" }), facts(), "auto", "within_auto_max"],
    ["₹301: manager", ask("fee_waiver", { amount: 301 }), facts(), "manager", "above_auto_max", `${FW}.auto_max_amount`],
    ["₹300.50: manager", ask("fee_waiver", { amount: 300.5 }), facts(), "manager", "above_auto_max"],
    ["second waiver in the stay: manager", ask("fee_waiver", { amount: 100 }), facts({ waivers_used: 1 }), "manager", "already_waived", `${FW}.auto_per_stay`],
    ["waivers unknown: manager", ask("fee_waiver", { amount: 100 }), facts({ waivers_used: undefined }), "manager", "waivers_unknown"],
  ]);
});

const PU = "thresholds.pickup.window";
describe("pickup", () => {
  table([
    ["06:00 sharp: booked", ask("pickup", { arrival_time: "06:00" }), facts(), "auto", "inside_pickup_window", PU],
    ["23:00 sharp: booked", ask("pickup", { arrival_time: "23:00" }), facts(), "auto", "inside_pickup_window"],
    ["05:59: manager", ask("pickup", { arrival_time: "05:59" }), facts(), "manager", "outside_pickup_window", PU],
    ["23:01: manager", ask("pickup", { arrival_time: "23:01" }), facts(), "manager", "outside_pickup_window"],
  ]);

  it("quotes the pickup price from the property file", () => {
    const d = run(ask("pickup", { arrival_time: "09:00" }));
    expect(d.kind === "auto" && d.detail).toEqual({ price: 900 });
  });
});

const EC = "thresholds.early_checkin";
describe("early check-in", () => {
  table([
    ["12:00, room clean: free", ask("early_checkin", { time: "12:00" }), facts(), "auto", "from_auto_from", `${EC}.auto_from`],
    ["11:59: manager", ask("early_checkin", { time: "11:59" }), facts(), "manager", "before_auto_from", `${EC}.auto_from`],
    ["12:00, room not clean: manager", ask("early_checkin", { time: "12:00" }), facts({ room_clean: false }), "manager", "room_not_clean"],
    ["12:00, room state unknown: manager", ask("early_checkin", { time: "12:00" }), facts({ room_clean: undefined }), "manager", "room_state_unknown"],
    ["14:00 is the normal check-in", ask("early_checkin", { time: "14:00" }), facts({ room_clean: false }), "auto", "within_checkin_time"],
  ]);
});

describe("always a person", () => {
  table([
    ["refund", ask("refund"), facts(), "manager", "manager_decides"],
    ["complaint compensation", ask("complaint_compensation"), facts(), "manager", "manager_decides"],
    ["safety", ask("safety"), facts(), "manager", "person_now"],
    ["asks for a person", ask("human_request"), facts(), "manager", "person_asked_for"],
  ]);
});

describe("unknown question", () => {
  table([
    ["answer found: answered", ask("unknown_question"), facts({ answer_found: true }), "auto", "answer_found"],
    ["no answer: manager once", ask("unknown_question"), facts({ answer_found: false }), "manager", "no_answer"],
  ]);
});
