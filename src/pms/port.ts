import type { Facts } from "@/src/policy/types";

// The property system as the desk sees it (D-N08). The demo implements it on SQLite (./sqlite.ts); a real hotel system would
// implement the same port. Every method that changes something also writes one event to the log, in the same transaction.

export type BookingStatus = "booked" | "checked_out" | "cancelled";

export type Booking = {
  code: string;
  guest_name: string;
  last_name: string;
  lang: string;
  room: string;
  room_type: string;
  check_in: string;
  nights: number;
  check_out: string;
  checkout_time: string | null;
  status: BookingStatus;
};

export type NewBooking = Pick<Booking, "code" | "guest_name" | "last_name" | "lang" | "room" | "nights">;

export type Room = { number: string; type: string; clean: boolean; issue: string | null };

export type OpenRequest = NonNullable<Facts["open"]>[number];

export interface PmsPort {
  booking(code: string): Booking | undefined;
  /** A booking only when the code and the last name match (case and spacing ignored): how a guest proves who they are. */
  verify(code: string, lastName: string): Booking | undefined;
  room(number: string): Room | undefined;
  rooms(): Room[];
  /** Whole-number share of rooms sold for the night of `date`. */
  occupancyPct(date: string): number;
  /** Clean rooms with no open fault and nobody staying tonight, by room type. */
  freeCleanRooms(): Record<string, string[]>;
  waiversUsed(code: string): number;
  /** Everything the policy engine needs about this booking now. `open` comes from the request store. */
  facts(code: string, open?: OpenRequest[]): Facts;

  /** A sandbox stay (judge mode, D-N13) starting tonight. The code must be new. */
  addBooking(b: NewBooking): Booking;
  moveRoom(code: string, to: string, why: string): { from: string; to: string };
  setCheckoutTime(code: string, time: string): void;
  recordWaiver(code: string, fee: string, amount: number): void;
  reportIssue(room: string, issue: string | null): void;
  setClean(room: string, clean: boolean): void;
}

export class PmsError extends Error {
  constructor(
    public code: "no_booking" | "no_room" | "room_taken" | "room_not_ready" | "not_in_house" | "exists",
    message: string,
  ) {
    super(message);
  }
}
