import type { Ctx } from "@/src/kipps/desk";
import { MockPayments } from "@/src/payment/mock";
import { isPmsError, PmsError } from "@/src/pms/port";
import { fixedCheckout } from "@/src/policy/offers";
import { amount } from "@/src/policy/rules";
import type { Escalation } from "./store";

// What an offer the manager chose does in the mock property system (PRD §5.5 step 6). The offer ids are the ones listed per
// request type in config/escalation.json; an offer with nothing to change in the mock (dinner, a taxi, credit) is recorded
// as one event, so the board and the export still show it happened. A change the property system refuses (no free room)
// throws a PmsError: the caller rolls the decision back and asks the manager for another answer.

export type Executed = Record<string, string | number | null>;

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v).trim());

/** Free, clean rooms for an upgrade, best first: the wished-for type when it ranks above the guest's, then each type up. */
export function upgradeRooms(ctx: Ctx, esc: Escalation): string[] {
  const b = ctx.pms.booking(str(esc.booking_code));
  if (!b) throw new PmsError("no_booking", `no booking ${esc.booking_code}`);
  const types = [...ctx.policy.property.room_types].sort((x, y) => x.night_rate - y.night_rate).map((t) => t.id);
  const above = types.slice(types.indexOf(b.room_type) + 1);
  const wish = str(esc.fields.desired_room_type);
  const order = above.includes(wish) ? [wish, ...above.filter((t) => t !== wish)] : above;
  const free = ctx.pms.freeCleanRooms();
  return order.flatMap((t) => (free[t] ?? []).filter((r) => r !== b.room));
}

/** Move into the first upgrade room that is free for the whole rest of the stay (free tonight is not enough). */
function upgrade(ctx: Ctx, esc: Escalation, why: string) {
  for (const room of upgradeRooms(ctx, esc)) {
    try {
      return ctx.pms.moveRoom(str(esc.booking_code), room, why);
    } catch (e) {
      if (!(isPmsError(e) && e.code === "room_taken")) throw e;
    }
  }
  throw new PmsError("no_room", "no upgrade room is free for the rest of the stay");
}

/** What one night in the guest's own room type costs. */
function nightRate(ctx: Ctx, code: string): number {
  const b = ctx.pms.booking(code);
  const type = b && ctx.policy.property.room_types.find((t) => t.id === b.room_type);
  if (!type) throw new PmsError("no_booking", `no booking ${code}`);
  return type.night_rate;
}

export function applyOffer(ctx: Ctx, esc: Escalation, offer: string): Executed {
  const code = str(esc.booking_code);
  const f = esc.fields;
  const half = offer.endsWith("_half");
  switch (offer) {
    case "late_checkout_free":
    case "late_checkout_half":
      ctx.pms.setCheckoutTime(code, str(f.until_time));
      return { checkout_time: str(f.until_time) };
    case "late_checkout_1300": {
      // The time is part of the offer id (late_checkout_1300 → 13:00), so the guest text and the system cannot disagree.
      const time = fixedCheckout(offer)!;
      ctx.pms.setCheckoutTime(code, time);
      return { checkout_time: time };
    }
    case "upgrade_free":
    case "upgrade_half": {
      const moved = upgrade(ctx, esc, str(f.reason) || offer);
      return { room: moved.to, from_room: moved.from };
    }
    case "waive_half":
    case "waive_full": {
      const waived = half ? amount(f.amount) / 2 : amount(f.amount);
      ctx.pms.recordWaiver(code, str(f.fee), waived);
      return { waived };
    }
    case "refund_full":
    case "refund_half":
    case "refund_one_night": {
      const pay = new MockPayments({ db: ctx.db, log: ctx.log, currency: ctx.policy.property.currency, now: ctx.now });
      const refunded = offer === "refund_one_night" ? nightRate(ctx, code) : half ? amount(f.amount) / 2 : amount(f.amount);
      const p = pay.refund(code, refunded, str(f.reason) || offer);
      return { refunded, payment: p.id };
    }
    default:
      ctx.log.append({ kind: "desk.offer_executed", booking_code: code || null, ref: esc.id, data: { offer } });
      return {};
  }
}
