import type { RunScore } from "@/src/live/score";

// Requests the server-side monitor opened during a live run (src/watch, D51, D61), read from the watch_seen table of a copy of the
// database: one row per guest message the monitor judged, with what it found (`why`) and the request it opened (`escalation_id`,
// empty when the request could not be opened). The agent's score (functions_correct, rate, escalations.live) is not changed by these
// rows: the monitor is reported beside it, and reached_manager is agent plus monitor (L3, D62).

export type MonitorRow = { at: string; why: string; escalation_id: string | null };
type Reader = { prepare(sql: string): { all(...args: string[]): unknown[] } };

/** watch_seen rows with a message time at or after `since` (and at or before `until`); a database without the table gives none. */
export function monitorRows(db: Reader, since: string, until?: string): MonitorRow[] {
  const has = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'watch_seen'").all();
  if (!has.length) return [];
  const rows = db.prepare("SELECT at, why, escalation_id FROM watch_seen WHERE at >= ? ORDER BY at").all(since) as MonitorRow[];
  return until ? rows.filter((r) => r.at <= until) : rows;
}

export type MonitorEscalations = RunScore["escalations"] & { monitor: number; monitor_by_why: Record<string, number>; reached_manager: number };

/** The run's escalations with the monitor's requests beside the agent's: counted by why, and the sum that reached the manager. */
export function withMonitor<T extends RunScore>(score: T, rows: MonitorRow[]): Omit<T, "escalations"> & { escalations: MonitorEscalations } {
  const opened = rows.filter((r) => typeof r.escalation_id === "string" && r.escalation_id !== "");
  const by: Record<string, number> = {};
  for (const r of opened) by[r.why] = (by[r.why] ?? 0) + 1;
  const monitor_by_why = Object.fromEntries(Object.entries(by).sort(([a], [b]) => a.localeCompare(b)));
  return {
    ...score,
    escalations: { ...score.escalations, monitor: opened.length, monitor_by_why, reached_manager: score.escalations.live + opened.length },
  };
}
