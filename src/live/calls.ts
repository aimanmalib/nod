import type { Db } from "@/src/db/open";
import { maskPhones } from "@/src/events/mask";

// The function call log (migration 7): one row per API function call, kept so a live run can be measured against what the agent
// was expected to call (docs/LIVE-RUN.md). Only the function name, status, result word and booking code are stored, and for
// spike S1 (D36) the class of the sender number the agent passed: none, manager or other — never the number.

export type Sender = "none" | "manager" | "other";
export type FunctionCall = { at: string; fn: string; status: number; result: string | null; booking_code: string | null; sender: Sender | null };

const word = (v: unknown) => (typeof v === "string" && /^[a-z_]{1,40}$/.test(v) ? v : null);
const code = (v: unknown) => (typeof v === "string" && v.trim() ? maskPhones(v.trim().toUpperCase()).slice(0, 24) : null);

/** Record one call. Never throws: a failed write must not change the agent's answer. */
export function recordCall(db: Db, at: Date, fn: string, status: number, body: Record<string, unknown>, input: unknown, sender: Sender): void {
  try {
    const i = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
    db.prepare("INSERT INTO function_calls (at, fn, status, result, booking_code, sender) VALUES (?, ?, ?, ?, ?, ?)").run(
      at.toISOString(),
      fn.slice(0, 40),
      status,
      word(body.result) ?? word(body.error),
      code(body.booking_code) ?? code(i.booking_code),
      sender,
    );
  } catch (e) {
    console.error("nod: function call not recorded:", e instanceof Error ? e.message : e);
  }
}

/** Calls at or after `since` (ISO), oldest first. */
export function callsSince(db: Db, since: string): FunctionCall[] {
  return db
    .prepare("SELECT at, fn, status, result, booking_code, sender FROM function_calls WHERE at >= ? ORDER BY id")
    .all(since) as FunctionCall[];
}
