import type { Db } from "@/src/db/open";
import { maskPhones } from "@/src/events/mask";

// The function call log (migration 7): one row per API function call, kept so a live run can be measured against what the agent
// was expected to call (docs/LIVE-RUN.md). Only the function name, status, result word and booking code are stored, and for
// spike S1 (D36) the class of the sender number the agent passed: none, manager or other — never the number. Since D55 every
// authorised call is a row (an unknown function name or a body that is not JSON too), with the milliseconds Nod took to answer.

export type Sender = "none" | "manager" | "other";
export type FunctionCall = {
  at: string;
  fn: string;
  status: number;
  result: string | null;
  booking_code: string | null;
  sender: Sender | null;
  /** Where the number came from (D53): param, body:<path>, query:<name>, header:<name>, none; null before migration 11. */
  sender_from?: string | null;
  /** Names of the request's body keys, query parameters and matching headers, comma-separated; never values. */
  request_keys?: string | null;
  /** Milliseconds from the request reaching the function runner to its answer (D55); null before migration 12. */
  ms?: number | null;
  /** The request whose decision this call's answer carried to the guest (X2a, body.answered_request); null otherwise. */
  answered?: string | null;
};

/** How the sender's number arrived (src/kipps/session.ts); only names, never the number. */
export type SenderSource = { from: string; keys: string[] };

/** A function name as the agent sent it, kept only when it looks like one (unknown names are recorded too, D55). */
const fnName = (v: string) => (/^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : "?");
const word = (v: unknown) => (typeof v === "string" && /^[a-z_]{1,40}$/.test(v) ? v : null);
const reqId = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : null);
const code = (v: unknown) => (typeof v === "string" && v.trim() ? maskPhones(v.trim().toUpperCase()).slice(0, 24) : null);

/** Record one call. Never throws: a failed write must not change the agent's answer. */
export function recordCall(
  db: Db,
  at: Date,
  fn: string,
  status: number,
  body: Record<string, unknown>,
  input: unknown,
  sender: Sender,
  source?: SenderSource,
  ms?: number,
): void {
  try {
    const i = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
    db.prepare(
      "INSERT INTO function_calls (at, fn, status, result, booking_code, sender, sender_from, request_keys, ms, answered) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(
      at.toISOString(),
      fnName(fn),
      status,
      word(body.result) ?? word(body.error),
      code(body.booking_code) ?? code(i.booking_code),
      sender,
      source ? source.from.slice(0, 80) : null,
      source ? source.keys.join(",").slice(0, 1000) : null,
      typeof ms === "number" && Number.isFinite(ms) && ms >= 0 ? Math.round(ms) : null,
      reqId(body.answered_request),
    );
  } catch (e) {
    console.error("nod: function call not recorded:", e instanceof Error ? e.message : e);
  }
}

/** Calls at or after `since` (ISO), oldest first. */
export function callsSince(db: Db, since: string): FunctionCall[] {
  return db
    .prepare("SELECT at, fn, status, result, booking_code, sender, sender_from, request_keys, ms, answered FROM function_calls WHERE at >= ? ORDER BY id")
    .all(since) as FunctionCall[];
}
