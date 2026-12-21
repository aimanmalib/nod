import { maskPhones } from "@/src/events/mask";
import type { Refusal } from "./auth";

// The one log line written when a function call is refused (D55, D79). It names the part of the check that failed, the
// function, a shortened user agent and the names of the body's top-level keys, so a live run can tell "Kipps called with an old
// URL" from "Kipps called without the X-Nod-Key header" from "someone else knocked". Never a secret value, never the body's
// values, never a number: every secret the server knows is cut out of the user agent and phone-shaped runs are masked.

const UA_MAX = 60;
const KEYS_MAX = 12;
const name = (v: string) => (/^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : "?");

/** The user agent, at most 60 characters, without any configured secret or phone-shaped run. */
export function shortAgent(ua: string | null, env: NodeJS.ProcessEnv = process.env): string {
  if (!ua) return "-";
  let s = ua.replace(/[\r\n\t]/g, " ");
  for (const k of ["NOD_FN_SECRET", "NOD_FN_KEY", "NOD_LINK_SECRET", "NOD_ADMIN_TOKEN", "KIPPS_API_KEY"]) {
    const v = env[k];
    if (v && v.length >= 8) s = s.split(v).join("•");
  }
  s = maskPhones(s);
  return s.length > UA_MAX ? `${s.slice(0, UA_MAX - 1)}…` : s;
}

/** Top-level key names of a JSON object body (names that look like identifiers only), or "-". */
export function bodyKeys(body: unknown): string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "-";
  const keys = Object.keys(body).filter((k) => /^[A-Za-z0-9_.-]{1,40}$/.test(k)).slice(0, KEYS_MAX);
  return keys.length ? keys.join(",") : "-";
}

export function refusedLine(fn: string, why: Refusal, ua: string | null, body: unknown, env: NodeJS.ProcessEnv = process.env): string {
  return `nod: function call refused (${why}): ${name(fn)} ua=${shortAgent(ua, env)} keys=${bodyKeys(body)}`;
}

/** The line for a refused decide_request (Q3, D100): the reason only — never the code, the sender or the request. */
export const refusedReplyLine = (why: string) => `nod: decide_request refused (${name(why)})`;
