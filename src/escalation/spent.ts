import type { Escalation } from "./store";

/** A judge-mode request nobody answered, `min` minutes after it ended. A guest's own request is never one, however old. */
export function isSpentTest(esc: Escalation, now: number, min: number | null): boolean {
  return min !== null && esc.fast_clock && esc.state === "expired" && now - Date.parse(esc.updated_at) >= min * 60_000;
}
