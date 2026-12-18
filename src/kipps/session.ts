import type { Input } from "./functions/shape";

// The sender's number as the Kipps platform passes it (D53). Kipps documents only that «the function uses the phone number of the
// active WhatsApp session» by default, not where that number sits in the request. In the live run of 18 December every function
// call arrived with an empty `phone` parameter (evidence/spikes/S1.json): the model cannot see the number to fill it. So Nod also
// looks where a platform would put it — body keys, query parameters and headers whose names match config/nod.json
// kipps.session_phone.key_pattern, holding a phone-shaped value — and records where it was found, never the value.

export type SessionPhoneConfig = { key_pattern: string; digits_min: number; digits_max: number; keys_max: number };

/** What the route saw besides the JSON body: URL query parameters and request headers. */
export type RequestMeta = { query?: URLSearchParams | Record<string, string>; headers?: Headers | Record<string, string> };

export type SessionPhone = {
  /** The number to use as `phone`, or "" when none arrived. */
  phone: string;
  /** Where it came from: param (the agent filled `phone`), body:<path>, query:<name>, header:<name>, or none. */
  from: string;
  /** Names (never values) of body keys, query parameters and matching headers, so a live run shows what Kipps sends. */
  keys: string[];
};

const NAME = /^[A-Za-z0-9_.-]{1,60}$/;

export function phoneShaped(v: unknown, c: SessionPhoneConfig): string {
  if (typeof v !== "string" && typeof v !== "number") return "";
  const s = String(v).trim();
  if (!/^\+?[\d\s().-]+$/.test(s)) return "";
  const d = s.replace(/\D/g, "").length;
  return d >= c.digits_min && d <= c.digits_max ? s : "";
}

const entries = (x: RequestMeta["query"] | RequestMeta["headers"]): [string, string][] =>
  !x ? [] : x instanceof Headers || x instanceof URLSearchParams ? [...x.entries()] : Object.entries(x);

/** Body key paths, one level deep: `a`, `a.b`. The `parameters` / `arguments` wrappers count as the top level (unwrap()). */
function bodyPaths(input: Input): [string, unknown][] {
  const out: [string, unknown][] = [];
  for (const [k, v] of Object.entries(input)) {
    if (k === "parameters" || k === "arguments") continue;
    out.push([k, v]);
    if (v && typeof v === "object" && !Array.isArray(v)) for (const [k2, v2] of Object.entries(v)) out.push([`${k}.${k2}`, v2]);
  }
  return out;
}

/**
 * Find the sender's number. A platform value (header, query, body key other than `phone`) wins over the `phone` parameter the
 * model filled, because the model cannot see the number and may guess. Nothing phone-shaped anywhere = phone "" and from "none".
 */
export function sessionPhone(input: Input, meta: RequestMeta | undefined, c: SessionPhoneConfig): SessionPhone {
  const re = new RegExp(c.key_pattern, "i");
  const keys: string[] = [];
  const found: { phone: string; from: string }[] = [];
  for (const [name, v] of entries(meta?.headers)) {
    if (!re.test(name) || !NAME.test(name)) continue;
    keys.push(`header:${name.toLowerCase()}`);
    const p = phoneShaped(v, c);
    if (p) found.push({ phone: p, from: `header:${name.toLowerCase()}` });
  }
  for (const [name, v] of entries(meta?.query)) {
    if (!NAME.test(name)) continue;
    keys.push(`query:${name}`);
    const p = re.test(name) ? phoneShaped(v, c) : "";
    if (p) found.push({ phone: p, from: `query:${name}` });
  }
  for (const [path, v] of bodyPaths(input)) {
    if (!NAME.test(path)) continue;
    keys.push(`body:${path}`);
    if (path === "phone") continue;
    const p = re.test(path.split(".").at(-1) ?? path) ? phoneShaped(v, c) : "";
    if (p) found.push({ phone: p, from: `body:${path}` });
  }
  const param = phoneShaped(input.phone, c);
  const pick = found[0] ?? (param ? { phone: param, from: "param" } : { phone: "", from: "none" });
  return { ...pick, keys: keys.slice(0, c.keys_max) };
}

/** The input a function sees: `phone` replaced by the session number when one arrived. */
export function withSessionPhone(input: Input, s: SessionPhone): Input {
  return s.phone ? { ...input, phone: s.phone } : input;
}
