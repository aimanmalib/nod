// Calendar arithmetic in the property's own time zone. Dates are "YYYY-MM-DD" strings, so they compare as text and
// never drift with the server's zone.

/** The calendar date at `now` in `timeZone`. */
export function localDate(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** "2026-12-16" + 2 → "2026-12-18". */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** A stay covers the night of `date` when it arrived on or before it and leaves after it. */
export const coversNight = (checkIn: string, nights: number, date: string) => checkIn <= date && date < addDays(checkIn, nights);
