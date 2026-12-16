import { openDb, type Db } from "@/src/db/open";
import { EventLog } from "@/src/events/log";
import { MockPayments } from "@/src/payment/mock";
import { SqlitePms } from "@/src/pms/sqlite";
import type { Seed } from "@/src/pms/seed";
import { fixture } from "./policy-fixture";

// A small frozen stay plan, so the tests pin behaviour and not the demo guests in data/pms.seed.json.
// Clock: 16 Dec 2026 11:30 in Udaipur. Rooms come from the property fixture (12 rooms: 101–106 and 204 standard, 201–203 and 301
// deluxe, 302 suite). Tonight: 101, 102, 201 taken. Tomorrow: 101, 201, 202 taken (3 of 12 = 25 %).

export const NOW = new Date("2026-12-16T06:00:00Z");
export const TODAY = "2026-12-16";

export const seed = (): Seed => ({
  fictional: true,
  bookings: [
    { code: "NOD-0001", guest_name: "Test Guest A", last_name: "Alpha", lang: "en", room: "101", arrive_in_days: -1, nights: 3 },
    { code: "NOD-0002", guest_name: "Test Guest B", last_name: "Bravo Kumar", lang: "hi", room: "102", arrive_in_days: -2, nights: 3 },
    { code: "NOD-0003", guest_name: "Test Guest C", last_name: "Charlie", lang: "hi-Latn", room: "201", arrive_in_days: 0, nights: 2 },
    { code: "NOD-0004", guest_name: "Test Guest D", last_name: "Delta", lang: "en", room: "202", arrive_in_days: 1, nights: 1 },
    { code: "NOD-0005", guest_name: "Test Guest E", last_name: "Echo", lang: "en", room: "103", arrive_in_days: -3, nights: 3 },
  ],
  rooms: { "103": { clean: false }, "105": { issue: "water" } },
});

export type World = { db: Db; log: EventLog; pms: SqlitePms; pay: MockPayments; cfg: ReturnType<typeof fixture> };

export function world(path = ":memory:", now: () => Date = () => NOW): World {
  const cfg = fixture();
  const db = openDb(path);
  const log = new EventLog(db, now);
  const pms = new SqlitePms({ db, property: cfg.property, log, now, seed: seed() });
  const pay = new MockPayments({ db, log, currency: cfg.property.currency, now });
  return { db, log, pms, pay, cfg };
}
