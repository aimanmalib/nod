import type { Property } from "@/src/config/schema";
import type { EscalationType, Facts, Fields } from "./types";

// One rule per request type. Each reads its thresholds from config/property.<id>.json and the facts the property system gave.
// A rule only says auto, manager or refuse, why, and which threshold decided; ./engine.ts adds the clause, priority and offers.
// Boundaries are inclusive where the clause says "up to", "until" or "from", and exclusive where it says "under".

export type Verdict = {
  kind: "auto" | "manager" | "refuse";
  /** snake_case reason id, stable for tests, the board and the event log. */
  reason: string;
  /** Path inside the property file, e.g. thresholds.fee_waiver.auto_max_amount. */
  threshold?: string;
  suggest?: string;
  detail?: Record<string, string | number>;
};

type Rule = (f: Fields, facts: Facts, p: Property) => Verdict;

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "14:30" → 870. Anything else → NaN, which no comparison accepts. */
export const minutes = (v: unknown): number => {
  const m = typeof v === "string" ? HHMM.exec(v.trim()) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : Number.NaN;
};

/** 300, "300", "₹ 2,500" → number. Anything else → NaN. */
export const amount = (v: unknown): number => {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return Number.NaN;
  const clean = v.replace(/[^\d.]/g, "");
  return clean ? Number(clean) : Number.NaN;
};

/** Inside a daily window, both ends included; a window that crosses midnight (22:00–05:00) wraps. */
export const inWindow = (t: number, from: number, to: number) => (from <= to ? t >= from && t <= to : t >= from || t <= to);

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const T = "thresholds";

const lateCheckout: Rule = (f, facts, p): Verdict => {
  const t = p.thresholds.late_checkout;
  const until = minutes(f.until_time);
  const base = `${T}.late_checkout`;
  if (until <= minutes(p.times.checkout)) return { kind: "auto", reason: "within_checkout_time", threshold: "times.checkout" };
  if (until > minutes(t.manager_until)) {
    const rate = facts.booking && p.room_types.find((r) => r.id === facts.booking!.room_type)?.night_rate;
    return { kind: "refuse", reason: "charged_as_full_night", threshold: `${base}.manager_until`, detail: rate ? { charge: rate } : undefined };
  }
  const suggest =
    facts.booking && facts.booking.nights >= t.suggest_free_from_nights ? "late_checkout_free" : "late_checkout_half";
  if (until > minutes(t.auto_until)) return { kind: "manager", reason: "after_auto_until", threshold: `${base}.auto_until`, suggest };
  if (facts.occupancy_tomorrow_pct === undefined) return { kind: "manager", reason: "occupancy_unknown", suggest };
  if (facts.occupancy_tomorrow_pct >= t.auto_occupancy_below_pct)
    return { kind: "manager", reason: "occupancy_high", threshold: `${base}.auto_occupancy_below_pct`, suggest };
  return { kind: "auto", reason: "within_auto_until", threshold: `${base}.auto_until`, detail: { until_time: str(f.until_time) } };
};

const roomMove: Rule = (f, facts, p) => {
  const t = p.thresholds.room_move;
  const fault = t.uninhabitable_issues.includes(str(f.reason));
  const suggest = fault && t.suggest_free_upgrade_when === "room_fault" ? "upgrade_free" : "upgrade_half";
  if (!facts.booking || !facts.free_clean_rooms) return { kind: "manager", reason: "rooms_unknown", suggest };
  const desired = str(f.desired_room_type);
  if (desired !== facts.booking.room_type) return { kind: "manager", reason: "different_room_type", suggest };
  const free = (facts.free_clean_rooms[desired] ?? []).filter((r) => r !== facts.booking!.room);
  if (!free.length) return { kind: "manager", reason: "no_same_type_free", suggest };
  return { kind: "auto", reason: "same_type_free", detail: { room: free[0] } };
};

const feeWaiver: Rule = (f, facts, p) => {
  const t = p.thresholds.fee_waiver;
  const base = `${T}.fee_waiver`;
  if (amount(f.amount) > t.auto_max_amount) return { kind: "manager", reason: "above_auto_max", threshold: `${base}.auto_max_amount` };
  if (facts.waivers_used === undefined) return { kind: "manager", reason: "waivers_unknown" };
  if (facts.waivers_used >= t.auto_per_stay) return { kind: "manager", reason: "already_waived", threshold: `${base}.auto_per_stay` };
  return { kind: "auto", reason: "within_auto_max", threshold: `${base}.auto_max_amount`, detail: { amount: amount(f.amount) } };
};

const pickup: Rule = (f, _facts, p) => {
  const w = p.thresholds.pickup.window;
  const at = minutes(f.arrival_time);
  if (!inWindow(at, minutes(w.from), minutes(w.to)))
    return { kind: "manager", reason: "outside_pickup_window", threshold: `${T}.pickup.window` };
  return { kind: "auto", reason: "inside_pickup_window", threshold: `${T}.pickup.window`, detail: { price: p.thresholds.pickup.price } };
};

const earlyCheckin: Rule = (f, facts, p) => {
  const t = p.thresholds.early_checkin;
  const at = minutes(f.time);
  if (at >= minutes(p.times.checkin)) return { kind: "auto", reason: "within_checkin_time", threshold: "times.checkin" };
  if (at < minutes(t.auto_from)) return { kind: "manager", reason: "before_auto_from", threshold: `${T}.early_checkin.auto_from` };
  if (t.needs_clean_room && facts.room_clean !== true)
    return { kind: "manager", reason: facts.room_clean === false ? "room_not_clean" : "room_state_unknown", threshold: `${T}.early_checkin.needs_clean_room` };
  return { kind: "auto", reason: "from_auto_from", threshold: `${T}.early_checkin.auto_from`, detail: { time: str(f.time) } };
};

const unknownQuestion: Rule = (_f, facts) =>
  facts.answer_found ? { kind: "auto", reason: "answer_found" } : { kind: "manager", reason: "no_answer" };

const always = (reason: string): Rule => () => ({ kind: "manager", reason });

export const rules: Record<EscalationType, Rule> = {
  late_checkout: lateCheckout,
  room_move: roomMove,
  fee_waiver: feeWaiver,
  refund: always("manager_decides"),
  complaint_compensation: always("manager_decides"),
  safety: always("person_now"),
  human_request: always("person_asked_for"),
  unknown_question: unknownQuestion,
  pickup,
  early_checkin: earlyCheckin,
};

/** Fields whose value must parse before a rule can read them; a value that does not parse counts as missing. */
export const parsers: Partial<Record<string, (v: unknown) => boolean>> = {
  until_time: (v) => !Number.isNaN(minutes(v)),
  arrival_time: (v) => !Number.isNaN(minutes(v)),
  time: (v) => !Number.isNaN(minutes(v)),
  amount: (v) => amount(v) >= 0,
};
