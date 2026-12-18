// How fast Nod answered the agent's function calls in a run (W3a, D55). Kipps asks for function answers under 5 seconds
// (docs.kipps.ai, WhatsApp agent function calling); the limit lives in config/live-run.json function_ms_limit. Rows recorded
// before migration 12 have no time and are left out of the figures but counted as untimed.

export type Timing = {
  calls: number;
  timed: number;
  median_ms: number | null;
  p95_ms: number | null;
  max_ms: number | null;
  limit_ms: number;
  over_limit: number;
};

/** Nearest-rank percentile of sorted values (p in 0..100). */
const rank = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];

export function summariseTiming(rows: { ms?: number | null }[], limitMs: number): Timing {
  const ms = rows.map((r) => r.ms).filter((v): v is number => typeof v === "number" && Number.isFinite(v)).sort((a, b) => a - b);
  const mid = Math.floor(ms.length / 2);
  return {
    calls: rows.length,
    timed: ms.length,
    median_ms: !ms.length ? null : ms.length % 2 ? ms[mid] : Math.round((ms[mid - 1] + ms[mid]) / 2),
    p95_ms: ms.length ? rank(ms, 95) : null,
    max_ms: ms.length ? ms[ms.length - 1] : null,
    limit_ms: limitMs,
    over_limit: ms.filter((v) => v > limitMs).length,
  };
}
