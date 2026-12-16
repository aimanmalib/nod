import seedRaw from "@/data/pms.seed.json";
import type { Property } from "@/src/config/schema";
import { z } from "zod";
import type { Db } from "@/src/db/open";
import { addDays, coversNight } from "./dates";

// The demo's fictional guests and stays (data/pms.seed.json). Dates are days from "today" in the property's time zone,
// so a fresh volume, or a reset before judging, always shows guests in house tonight. Rooms come from config/property.<id>.json.

export const seedSchema = z.object({
  fictional: z.literal(true),
  bookings: z
    .array(
      z.object({
        code: z.string().regex(/^NOD-\d{4}$/),
        guest_name: z.string().min(1),
        last_name: z.string().min(1),
        lang: z.string().min(2),
        room: z.string().min(1),
        arrive_in_days: z.number().int(),
        nights: z.number().int().positive(),
      }),
    )
    .min(1),
  rooms: z.record(z.string(), z.object({ clean: z.boolean().optional(), issue: z.string().nullable().optional() })),
});

export type Seed = z.infer<typeof seedSchema>;

export const demoSeed = (): Seed => seedSchema.parse(seedRaw);

/** Problems that span the seed and the property: unknown rooms, two stays in one room on the same night, repeated codes. */
export function checkSeed(seed: Seed, property: Property): string[] {
  const rooms = new Set(property.rooms.map((r) => r.number));
  const problems: string[] = [];
  const codes = new Set<string>();
  for (const b of seed.bookings) {
    if (codes.has(b.code)) problems.push(`${b.code}: code used twice`);
    codes.add(b.code);
    if (!rooms.has(b.room)) problems.push(`${b.code}: room ${b.room} is not in the property`);
    if (!property.guest_languages.includes(b.lang)) problems.push(`${b.code}: language ${b.lang} is not in guest_languages`);
  }
  for (const r of Object.keys(seed.rooms)) if (!rooms.has(r)) problems.push(`rooms.${r}: not in the property`);
  const day0 = "2000-01-01";
  for (const [i, a] of seed.bookings.entries())
    for (const b of seed.bookings.slice(i + 1)) {
      if (a.room !== b.room) continue;
      const aIn = addDays(day0, a.arrive_in_days);
      const bIn = addDays(day0, b.arrive_in_days);
      const clash = [...Array(a.nights).keys()].some((n) => coversNight(bIn, b.nights, addDays(aIn, n)));
      if (clash) problems.push(`${a.code} and ${b.code}: room ${a.room} on the same night`);
    }
  return problems;
}

/** Empty the property tables and load the seed. Rows are deleted; tables are kept, never dropped. Events are kept. */
export function loadSeed(db: Db, seed: Seed, property: Property, today: string) {
  const problems = checkSeed(seed, property);
  if (problems.length) throw new Error(`data/pms.seed.json:\n- ${problems.join("\n- ")}`);
  db.exec("DELETE FROM payments; DELETE FROM waivers; DELETE FROM bookings; DELETE FROM rooms;");
  const room = db.prepare("INSERT INTO rooms (number, type, clean, issue) VALUES (?, ?, ?, ?)");
  for (const r of property.rooms) {
    const s = seed.rooms[r.number] ?? {};
    room.run(r.number, r.type, s.clean === false ? 0 : 1, s.issue ?? null);
  }
  const booking = db.prepare(
    "INSERT INTO bookings (code, guest_name, last_name, lang, room, check_in, nights) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  for (const b of seed.bookings)
    booking.run(b.code, b.guest_name, b.last_name, b.lang, b.room, addDays(today, b.arrive_in_days), b.nights);
}
