import type { Db } from "@/src/db/open";
import { maskDeep, maskPhones } from "./mask";

// The append-only event log: every change the desk makes (a room move, a waiver, a payment, later a decision card) is one row.
// The board, the scenario suite and evidence/ read from here. Rows are never updated or deleted by the app.

export type EventData = Record<string, string | number | boolean | null | string[]>;

export type NodEvent = {
  id: number;
  at: string;
  kind: string;
  booking_code: string | null;
  ref: string | null;
  data: EventData;
};

export type NewEvent = { kind: string; booking_code?: string | null; ref?: string | null; data?: EventData };

const KIND = /^[a-z]+(\.[a-z_]+)+$/;

type Row = Omit<NodEvent, "data"> & { data: string };

export class EventLog {
  constructor(
    private db: Db,
    private now: () => Date = () => new Date(),
  ) {}

  /** Append one event. Kinds are "area.what" in snake case (pms.room_moved). Phone numbers are masked in every text field. */
  append(e: NewEvent): NodEvent {
    if (!KIND.test(e.kind)) throw new Error(`event kind "${e.kind}" must look like area.what_happened`);
    const at = this.now().toISOString();
    const data = maskDeep(e.data ?? {});
    const booking_code = e.booking_code ? maskPhones(e.booking_code) : null;
    const ref = e.ref ? maskPhones(e.ref) : null;
    const r = this.db
      .prepare("INSERT INTO events (at, kind, booking_code, ref, data) VALUES (?, ?, ?, ?, ?)")
      .run(at, e.kind, booking_code, ref, JSON.stringify(data));
    return { id: Number(r.lastInsertRowid), at, kind: e.kind, booking_code, ref, data };
  }

  /** Events in order, optionally after an id (for polling) or for one booking. */
  list(opts: { afterId?: number; booking?: string; limit?: number } = {}): NodEvent[] {
    const rows = this.db
      .prepare(
        `SELECT id, at, kind, booking_code, ref, data FROM events
         WHERE id > ? AND (? IS NULL OR booking_code = ?) ORDER BY id LIMIT ?`,
      )
      .all(opts.afterId ?? 0, opts.booking ?? null, opts.booking ?? null, opts.limit ?? 10_000) as Row[];
    return rows.map((r) => ({ ...r, data: JSON.parse(r.data) as EventData }));
  }

  count(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM events").get() as { n: number }).n;
  }
}
