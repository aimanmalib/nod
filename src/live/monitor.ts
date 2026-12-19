import type { MonitorRow } from "@/src/live/score";

// Requests the server-side monitor opened during a live run (src/watch, D51, D61), read from the watch_seen table of a copy of the
// database: one row per guest message the monitor judged, with what it found (`why`) and the request it opened (`escalation_id`,
// empty when the request could not be opened). They are counted by withMonitor in src/live/score.ts (L3, D62).

type Reader = { prepare(sql: string): { all(...args: string[]): unknown[] } };

/** watch_seen rows with a message time at or after `since` (and at or before `until`); a database without the table gives none. */
export function monitorRows(db: Reader, since: string, until?: string): MonitorRow[] {
  const has = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'watch_seen'").all();
  if (!has.length) return [];
  const rows = db.prepare("SELECT at, why, escalation_id FROM watch_seen WHERE at >= ? ORDER BY at").all(since) as MonitorRow[];
  return until ? rows.filter((r) => r.at <= until) : rows;
}
