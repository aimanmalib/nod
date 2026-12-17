import { describe, expect, test } from "vitest";
import { decide } from "@/src/policy/engine";
import { activeProperty } from "@/src/config/load";
import { PmsError } from "@/src/pms/port";
import { checkSeed, demoSeed } from "@/src/pms/seed";
import { quiet } from "./policy-fixture";
import { NOW, seed, TODAY, world } from "./pms-fixture";

const code = (e: unknown) => (e instanceof PmsError ? e.code : String(e));
const fails = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return code(e);
  }
  return "no error";
};

describe("facts for the policy engine", () => {
  test("a guest in house gets every fact the rules read", () => {
    const { pms } = world();
    const f = pms.facts("NOD-0001", [{ id: "r1", type: "refund", key: "refund:nod-0001" }]);
    expect(f.booking).toEqual({ code: "NOD-0001", room: "101", room_type: "standard", nights: 3 });
    expect(f.occupancy_tomorrow_pct).toBe(25);
    expect(f.waivers_used).toBe(0);
    expect(f.room_clean).toBe(true);
    expect(f.open).toHaveLength(1);
    // 103 is dirty, 105 has a fault, 101 and 102 are taken tonight.
    expect(f.free_clean_rooms?.standard).toEqual(["104", "106", "204"]);
    expect(f.free_clean_rooms?.deluxe).toEqual(["202", "203", "301"]);
  });

  test("an unknown or finished booking gives no booking facts, so the engine asks a person", () => {
    const { pms, db, cfg } = world();
    expect(pms.facts("NOD-9999").booking).toBeUndefined();
    db.prepare("UPDATE bookings SET status = 'checked_out' WHERE code = 'NOD-0005'").run();
    const f = pms.facts("NOD-0005");
    expect(f.waivers_used).toBeUndefined();
    const d = decide({ type: "fee_waiver", fields: { booking_code: "NOD-0005", fee: "minibar", amount: 100, reason: "x" } }, f, quiet, cfg);
    expect(d.kind).toBe("manager");
  });

  test("a room with a fault is not clean for early check-in", () => {
    const { pms } = world();
    pms.reportIssue("201", "ac");
    expect(pms.facts("NOD-0003").room_clean).toBe(false);
  });

  test("codes are read in any case; the last name must match to verify", () => {
    const { pms } = world();
    expect(pms.booking(" nod-0002 ")?.code).toBe("NOD-0002");
    expect(pms.verify("NOD-0002", "  bravo   KUMAR ")?.room).toBe("102");
    expect(pms.verify("NOD-0002", "Bravo")).toBeUndefined();
  });
});

describe("the desk changes the property system", () => {
  test("AC fault → engine picks a free room of the same type → the move is in the database and the log", () => {
    const { pms, log, cfg } = world();
    pms.reportIssue("101", "ac");
    const req = { type: "room_move" as const, fields: { booking_code: "NOD-0001", reason: "ac", desired_room_type: "standard" } };
    const d = decide(req, pms.facts("NOD-0001"), quiet, cfg);
    expect(d.kind).toBe("auto");
    const to = d.kind === "auto" ? String(d.detail?.room) : "";
    expect(pms.moveRoom("NOD-0001", to, "ac")).toEqual({ from: "101", to });
    expect(pms.booking("NOD-0001")?.room).toBe(to);
    expect(pms.room("101")).toMatchObject({ clean: false, issue: "ac" });
    expect(pms.facts("NOD-0001").free_clean_rooms?.standard).not.toContain(to);
    expect(log.list({ booking: "NOD-0001" }).at(-1)).toMatchObject({ kind: "pms.room_moved", data: { from: "101", to, why: "ac" } });
  });

  test("a move is refused into a taken, dirty or faulty room, and for an unknown booking; nothing changes", () => {
    const { pms, log } = world();
    const events = log.count();
    expect(fails(() => pms.moveRoom("NOD-0001", "102", "ac"))).toBe("room_taken");
    expect(fails(() => pms.moveRoom("NOD-0001", "202", "ac"))).toBe("room_taken"); // free tonight, taken tomorrow
    expect(fails(() => pms.moveRoom("NOD-0001", "103", "ac"))).toBe("room_not_ready");
    expect(fails(() => pms.moveRoom("NOD-0001", "105", "ac"))).toBe("room_not_ready");
    expect(fails(() => pms.moveRoom("NOD-0001", "999", "ac"))).toBe("no_room");
    expect(fails(() => pms.moveRoom("NOD-9999", "104", "ac"))).toBe("no_booking");
    expect(pms.booking("NOD-0001")?.room).toBe("101");
    expect(log.count()).toBe(events);
  });

  test("late checkout: the new time is stored and logged", () => {
    const { pms, log } = world();
    expect(pms.booking("NOD-0001")?.checkout_time).toBeNull();
    pms.setCheckoutTime("NOD-0001", "12:00");
    expect(pms.booking("NOD-0001")?.checkout_time).toBe("12:00");
    expect(log.list().at(-1)).toMatchObject({ kind: "pms.checkout_time_set", data: { from: "11:00", to: "12:00" } });
  });

  test("a waiver counts against the stay: the second one goes to the manager", () => {
    const { pms, cfg } = world();
    const req = { type: "fee_waiver" as const, fields: { booking_code: "NOD-0001", fee: "minibar", amount: 200, reason: "x" } };
    expect(decide(req, pms.facts("NOD-0001"), quiet, cfg).kind).toBe("auto");
    pms.recordWaiver("NOD-0001", "minibar", 200);
    expect(pms.waiversUsed("NOD-0001")).toBe(1);
    const d = decide(req, pms.facts("NOD-0001"), quiet, cfg);
    expect(d).toMatchObject({ kind: "manager", reason: "already_waived" });
  });

  test("occupancy follows the stays", () => {
    const { pms, db } = world();
    expect(pms.occupancyPct("2026-12-17")).toBe(25);
    db.prepare("UPDATE bookings SET status = 'cancelled' WHERE code = 'NOD-0004'").run();
    expect(pms.occupancyPct("2026-12-17")).toBe(17);
  });

  test("reset loads the seed again and keeps the event log", () => {
    const { pms, log } = world();
    pms.moveRoom("NOD-0001", "104", "ac");
    const n = log.count();
    pms.reset(seed());
    expect(pms.booking("NOD-0001")?.room).toBe("101");
    expect(log.count()).toBe(n + 1);
  });
});

describe("seed data", () => {
  test("the demo seed fits every enabled property: known rooms and languages, one stay per room per night", () => {
    const s = demoSeed();
    expect(s.fictional).toBe(true);
    expect(checkSeed(s, activeProperty().property)).toEqual([]);
  });

  test("the check catches two stays in one room, an unknown room and a repeated code", () => {
    const p = activeProperty().property;
    const s = seed();
    s.bookings.push({ ...s.bookings[0], code: "NOD-0009", arrive_in_days: 1, nights: 1 });
    s.bookings.push({ ...s.bookings[1], room: "999", code: "NOD-0010" });
    s.bookings.push({ ...s.bookings[2], code: "NOD-0001", arrive_in_days: 5 });
    const problems = checkSeed(s, p).join("\n");
    expect(problems).toMatch(/NOD-0001 and NOD-0009: room 101/);
    expect(problems).toMatch(/room 999 is not in the property/);
    expect(problems).toMatch(/NOD-0001: code used twice/);
  });
});

describe("sandbox stays (judge mode)", () => {
  test("judges do not take rooms from each other or raise the occupancy; the seeded hotel still counts", async () => {
    const { SqlitePms } = await import("@/src/pms/sqlite");
    const w = world();
    // The fixture clock, not the wall clock: the seeded stays are dated from NOW, so a later run day must not move them.
    const pms = new SqlitePms({ db: w.db, property: w.cfg.property, log: w.log, sandbox: "NOD-J", now: () => NOW });
    const before = pms.occupancyPct(TODAY);
    const upgrade = "301"; // deluxe, free tonight and tomorrow in the fixture plan
    for (const c of ["NOD-J0001", "NOD-J0002"]) {
      pms.addBooking({ code: c, guest_name: "Judge", last_name: "Judge", lang: "en", room: "204", nights: 2 });
      expect(pms.moveRoom(c, upgrade, "ac").to).toBe(upgrade);
    }
    expect(pms.occupancyPct(TODAY)).toBe(before);
    // A seeded stay is still in the way of everyone.
    expect(fails(() => pms.moveRoom("NOD-J0001", "201", "ac"))).toBe("room_taken");
  });
});
