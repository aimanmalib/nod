import { rawConfig, parseConfig } from "@/src/config/load";
import type { Facts, Load, PolicyConfig, Request } from "@/src/policy/types";

// A frozen copy of the policy thresholds, so the table tests pin the rules and not whatever the owner sets in config/ later.
// The values are the ones the product spec wrote down: 11:00 checkout, 12:00 free, 16:00 manager, ₹300 waiver, pickup 06:00–23:00,
// a free late checkout suggested from 3 nights, auto only under 80 % occupancy. Shape comes from the real file, so it stays valid.

export const fixture = (): PolicyConfig => {
  const raw = structuredClone(rawConfig()) as { properties: Record<string, any> } & ReturnType<typeof rawConfig>;
  const p = raw.properties.udaipur;
  p.times = { checkin: "14:00", checkout: "11:00" };
  p.room_types = [
    { id: "standard", name: "Standard", night_rate: 3000 },
    { id: "deluxe", name: "Deluxe", night_rate: 5000 },
    { id: "suite", name: "Suite", night_rate: 8000 },
  ];
  p.thresholds = {
    late_checkout: {
      auto_until: "12:00",
      auto_occupancy_below_pct: 80,
      manager_until: "16:00",
      suggest_free_from_nights: 3,
      suggest_pct_of_night_rate: 50,
      after_manager_until: "full_night_rate",
    },
    room_move: { uninhabitable_issues: ["ac", "water", "leak"], suggest_free_upgrade_when: "room_fault" },
    fee_waiver: { auto_max_amount: 300, auto_per_stay: 1 },
    pickup: { price: 900, window: { from: "06:00", to: "23:00" } },
    early_checkin: { auto_from: "12:00", needs_clean_room: true },
  };
  const set = parseConfig(raw);
  return {
    propertyFile: "config/property.udaipur.json",
    property: set.properties.udaipur,
    escalation: set.escalation,
    rateLimits: { request_action_per_booking_per_hour: 20, functions_per_hour: 600 },
  };
};

export const quiet: Load = { booking_last_hour: 0, functions_last_hour: 0 };

/** A guest in standard room 204 on a two-night stay, nothing waived yet, tomorrow half full. */
export const facts = (over: Facts = {}): Facts => ({
  booking: { code: "NOD-1001", room: "204", room_type: "standard", nights: 2 },
  occupancy_tomorrow_pct: 50,
  free_clean_rooms: { standard: ["105"], deluxe: ["201"], suite: [] },
  waivers_used: 0,
  room_clean: true,
  answer_found: false,
  open: [],
  ...over,
});

/** Every required field filled with a plausible value, then overridden. */
export const ask = (type: Request["type"], fields: Request["fields"] = {}): Request => {
  const base: Record<Request["type"], Request["fields"]> = {
    late_checkout: { booking_code: "NOD-1001", until_time: "12:00" },
    room_move: { booking_code: "NOD-1001", reason: "ac", desired_room_type: "standard" },
    fee_waiver: { booking_code: "NOD-1001", fee: "minibar", amount: 300, reason: "not_used" },
    refund: { booking_code: "NOD-1001", amount: 2500, currency: "INR", reason: "tour_cancelled" },
    complaint_compensation: { booking_code: "NOD-1001", issue: "noise", severity: "low", ask: "discount" },
    safety: { location: "room_204", issue: "smoke" },
    human_request: { reason: "talk_to_person" },
    unknown_question: { question_en: "Is there a gym?", topic: "gym" },
    pickup: { booking_code: "NOD-1001", arrival_mode: "train", arrival_time: "06:00" },
    early_checkin: { booking_code: "NOD-1001", time: "12:00" },
  };
  return { type, fields: { ...base[type], ...fields } };
};
