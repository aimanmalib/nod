import type { Property } from "@/src/config/schema";
import { tx, type Db } from "@/src/db/open";
import type { EventLog } from "@/src/events/log";
import type { Facts } from "@/src/policy/types";
import { addDays, coversNight, localDate } from "./dates";
import { PmsError, type Booking, type BookingStatus, type NewBooking, type OpenRequest, type PmsPort, type Room } from "./port";
import { demoSeed, loadSeed, type Seed } from "./seed";

// The mock property system on SQLite. It holds rooms, stays and waivers of one fictional property and changes them when
// the desk acts. "Tonight" and "tomorrow" are calendar dates in the property's time zone at the injected clock.

type BookingRow = Omit<Booking, "room_type" | "check_out" | "status"> & { status: BookingStatus; room_type: string };
type RoomRow = { number: string; type: string; clean: number; issue: string | null };

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export type SqlitePmsOptions = {
  db: Db;
  property: Property;
  log: EventLog;
  now?: () => Date;
  seed?: Seed;
  /** Booking-code prefix of sandbox stays (judge mode, D-N13): see `taken`. */
  sandbox?: string;
};

export class SqlitePms implements PmsPort {
  private db: Db;
  private property: Property;
  private log: EventLog;
  private now: () => Date;
  private sandbox?: string;

  constructor(o: SqlitePmsOptions) {
    this.sandbox = o.sandbox;
    this.db = o.db;
    this.property = o.property;
    this.log = o.log;
    this.now = o.now ?? (() => new Date());
    const empty = (this.db.prepare("SELECT COUNT(*) AS n FROM rooms").get() as { n: number }).n === 0;
    if (empty) this.reset(o.seed ?? demoSeed());
  }

  /** Load the seed again (demo reset). The event log is kept and records the reset. */
  reset(seed: Seed = demoSeed()) {
    tx(this.db, () => {
      loadSeed(this.db, seed, this.property, this.today());
      this.log.append({ kind: "pms.seeded", data: { bookings: seed.bookings.length, rooms: this.property.rooms.length } });
    });
  }

  today = () => localDate(this.now(), this.property.timezone);

  booking(code: string): Booking | undefined {
    const r = this.db
      .prepare(
        `SELECT b.code, b.guest_name, b.last_name, b.lang, b.room, r.type AS room_type, b.check_in, b.nights, b.checkout_time, b.status
         FROM bookings b JOIN rooms r ON r.number = b.room WHERE b.code = ?`,
      )
      .get(code.trim().toUpperCase()) as BookingRow | undefined;
    return r && { ...r, check_out: addDays(r.check_in, r.nights) };
  }

  verify(code: string, lastName: string) {
    const b = this.booking(code);
    return b && norm(b.last_name) === norm(lastName) ? b : undefined;
  }

  room(number: string): Room | undefined {
    const r = this.db.prepare("SELECT number, type, clean, issue FROM rooms WHERE number = ?").get(number) as RoomRow | undefined;
    return r && { ...r, clean: r.clean === 1 };
  }

  rooms(): Room[] {
    return (this.db.prepare("SELECT number, type, clean, issue FROM rooms ORDER BY number").all() as RoomRow[]).map((r) => ({
      ...r,
      clean: r.clean === 1,
    }));
  }

  private stays(): { code: string; room: string; check_in: string; nights: number }[] {
    return this.db.prepare("SELECT code, room, check_in, nights FROM bookings WHERE status = 'booked'").all() as never;
  }

  /**
   * Rooms with a stay on the night of `date`, except the stay `except`. Sandbox stays never count: each judge plays against
   * the fictional hotel as seeded plus their own stay, so one judge's upgrade does not use up the room the next judge needs,
   * and judges do not raise each other's occupancy (D13).
   */
  private taken(date: string, except?: string) {
    const sandbox = this.sandbox;
    const counts = (code: string) => code !== except && !(sandbox && code.startsWith(sandbox));
    return new Set(this.stays().filter((s) => counts(s.code) && coversNight(s.check_in, s.nights, date)).map((s) => s.room));
  }

  occupancyPct(date: string) {
    const total = this.property.rooms.length;
    return total ? Math.round((this.taken(date).size / total) * 100) : 0;
  }

  freeCleanRooms() {
    const taken = this.taken(this.today());
    const out: Record<string, string[]> = Object.fromEntries(this.property.room_types.map((t) => [t.id, []]));
    for (const r of this.rooms()) if (r.clean && !r.issue && !taken.has(r.number)) (out[r.type] ??= []).push(r.number);
    return out;
  }

  waiversUsed(code: string) {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM waivers WHERE booking_code = ?").get(code) as { n: number }).n;
  }

  facts(code: string, open: OpenRequest[] = []): Facts {
    const shared: Facts = {
      occupancy_tomorrow_pct: this.occupancyPct(addDays(this.today(), 1)),
      free_clean_rooms: this.freeCleanRooms(),
      open,
    };
    const b = this.booking(code);
    if (!b || b.status !== "booked") return shared;
    const room = this.room(b.room);
    return {
      ...shared,
      booking: { code: b.code, room: b.room, room_type: b.room_type, nights: b.nights },
      waivers_used: this.waiversUsed(b.code),
      room_clean: room ? room.clean && !room.issue : undefined,
    };
  }

  private mustBook(code: string): Booking {
    const b = this.booking(code);
    if (!b) throw new PmsError("no_booking", `no booking ${code}`);
    if (b.status !== "booked") throw new PmsError("not_in_house", `booking ${code} is ${b.status}`);
    return b;
  }

  private mustRoom(number: string): Room {
    const r = this.room(number);
    if (!r) throw new PmsError("no_room", `no room ${number}`);
    return r;
  }

  addBooking(b: NewBooking) {
    return tx(this.db, () => {
      this.mustRoom(b.room);
      const code = b.code.trim().toUpperCase();
      if (this.booking(code)) throw new PmsError("exists", `booking ${code} already exists`);
      this.db
        .prepare("INSERT INTO bookings (code, guest_name, last_name, lang, room, check_in, nights) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(code, b.guest_name, b.last_name, b.lang, b.room, this.today(), b.nights);
      this.log.append({ kind: "pms.booking_added", booking_code: code, data: { room: b.room, nights: b.nights, sandbox: true } });
      return this.booking(code)!;
    });
  }

  moveRoom(code: string, to: string, why: string) {
    return tx(this.db, () => {
      const b = this.mustBook(code);
      const target = this.mustRoom(to);
      if (!target.clean || target.issue) throw new PmsError("room_not_ready", `room ${to} is not clean and ready`);
      const today = this.today();
      const from = b.check_in > today ? b.check_in : today;
      for (let d = from; d < b.check_out; d = addDays(d, 1))
        if (this.taken(d, b.code).has(to)) throw new PmsError("room_taken", `room ${to} is taken on ${d}`);
      this.db.prepare("UPDATE bookings SET room = ? WHERE code = ?").run(to, b.code);
      this.db.prepare("UPDATE rooms SET clean = 0 WHERE number = ?").run(b.room);
      this.log.append({
        kind: "pms.room_moved",
        booking_code: b.code,
        data: { from: b.room, to, from_type: b.room_type, to_type: target.type, why },
      });
      return { from: b.room, to };
    });
  }

  setCheckoutTime(code: string, time: string) {
    tx(this.db, () => {
      const b = this.mustBook(code);
      this.db.prepare("UPDATE bookings SET checkout_time = ? WHERE code = ?").run(time, b.code);
      this.log.append({ kind: "pms.checkout_time_set", booking_code: b.code, data: { from: b.checkout_time ?? this.property.times.checkout, to: time } });
    });
  }

  recordWaiver(code: string, fee: string, amount: number) {
    tx(this.db, () => {
      const b = this.mustBook(code);
      this.db.prepare("INSERT INTO waivers (booking_code, fee, amount, at) VALUES (?, ?, ?, ?)").run(b.code, fee, amount, this.now().toISOString());
      this.log.append({ kind: "pms.fee_waived", booking_code: b.code, data: { fee, amount, currency: this.property.currency } });
    });
  }

  reportIssue(room: string, issue: string | null) {
    tx(this.db, () => {
      this.mustRoom(room);
      this.db.prepare("UPDATE rooms SET issue = ? WHERE number = ?").run(issue, room);
      this.log.append({ kind: issue ? "pms.room_fault" : "pms.room_fixed", ref: room, data: { room, issue } });
    });
  }

  setClean(room: string, clean: boolean) {
    tx(this.db, () => {
      this.mustRoom(room);
      this.db.prepare("UPDATE rooms SET clean = ? WHERE number = ?").run(clean ? 1 : 0, room);
      this.log.append({ kind: clean ? "pms.room_cleaned" : "pms.room_dirty", ref: room, data: { room } });
    });
  }
}
