import type { Booking } from "@/src/pms/port";
import { amount, minutes } from "./rules";
import type { Fields, PolicyConfig } from "./types";

// Which of a type's offers can be carried out for THIS request (D157). On 23 December the decision page listed «a full refund» for
// a request whose amount was 0, and «checkout moved to , free of charge» for a complaint without an hour: the first was refused,
// the second had nothing to do. What an offer reads from the request is listed in config/escalation.json `offer_needs`.

/** The field says something an offer can use: an amount above 0, a time that parses, or any other text. */
function usable(name: string, v: Fields[string]): boolean {
  if (v === undefined || v === null || String(v).trim() === "") return false;
  if (name === "amount") return amount(v) > 0;
  if (name === "until_time") return !Number.isNaN(minutes(v));
  return true;
}

/** late_checkout_1300 → "13:00": the hour is part of the offer id. Null for every other offer. */
export function fixedCheckout(offer: string): string | null {
  const m = /^late_checkout_(\d{2})(\d{2})$/.exec(offer);
  return m ? `${m[1]}:${m[2]}` : null;
}

export function possibleOffers(offers: string[], fields: Fields, cfg: PolicyConfig, booking?: Pick<Booking, "checkout_time">): string[] {
  const now = booking && minutes(booking.checkout_time ?? cfg.property.times.checkout);
  return offers.filter((o) => {
    const need = cfg.escalation.offer_needs[o];
    if (need?.with && !usable(need.with, fields[need.with])) return false;
    if (need?.without && usable(need.without, fields[need.without])) return false;
    // A fixed hour that is not later than the checkout the guest already has would take something away.
    const at = fixedCheckout(o);
    return at === null || now === undefined || minutes(at) > now;
  });
}
