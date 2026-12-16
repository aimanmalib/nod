import type { Load } from "./types";

// Counts calls in a sliding hour, in memory, for the two rate limits in config/nod.json `rate_limits`.
// One process serves the demo (D-N08), so memory is enough; a restart forgets the counts, which only makes the desk less strict.

export const HOUR_MS = 60 * 60 * 1000;
const ALL = "*";

export class HourWindow {
  private hits = new Map<string, number[]>();
  constructor(private readonly windowMs = HOUR_MS) {}

  private recent(key: string, now: number) {
    const kept = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (kept.length) this.hits.set(key, kept);
    else this.hits.delete(key);
    return kept;
  }

  /** Calls in the window before `now`, for one booking and for all functions. */
  load(booking: string | undefined, now: number): Load {
    return {
      booking_last_hour: booking ? this.recent(`b:${booking}`, now).length : 0,
      functions_last_hour: this.recent(ALL, now).length,
    };
  }

  /** Record a call. Call it after reading `load`, so the limit counts the calls before this one. */
  hit(booking: string | undefined, now: number) {
    this.hits.set(ALL, [...this.recent(ALL, now), now]);
    if (booking) this.hits.set(`b:${booking}`, [...this.recent(`b:${booking}`, now), now]);
  }
}
