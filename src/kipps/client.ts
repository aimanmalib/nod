import type { NodConfig } from "@/src/config/schema";
import type { BudgetGuard, Use } from "./budget";

// The Kipps API client (PRD §5.2 / §5.4 / §5.8). It sends WhatsApp templates, reads the wallet, tests the key and carries
// the Contacts calls (D-N17).
// - Auth (S0): the styles in config/nod.json kipps.auth are tried in order; a 401 or 403 moves to the next style and the one
//   that worked is kept. KIPPS_AUTH_STYLE pins a style once S0 has measured it.
// - Retries: send_template_attempts tries for a timeout, a network error or a 5xx; any other 4xx stops at once.
// - Credits: every call passes the budget guard first; a 402 "Insufficient credits" records a zero balance.
// fetch is injected, so tests never reach Kipps. The key never appears in a result, an error or the event log.

export type KippsEnv = { baseUrl?: string; apiKey?: string; orgId?: string; authStyle?: string };

export const kippsEnv = (env: NodeJS.ProcessEnv = process.env): KippsEnv => ({
  baseUrl: env.KIPPS_BASE_URL,
  apiKey: env.KIPPS_API_KEY,
  orgId: env.KIPPS_ORG_ID,
  authStyle: env.KIPPS_AUTH_STYLE,
});

/** template_components: Meta components beyond the body, e.g. the short card's URL button parameter (send-template schema). */
export type Template = { to: string; template_name: string; parameters: { body: string[] }; template_components?: unknown[] };

export type Failure = "not_configured" | "budget" | "insufficient_credits" | "unauthorized" | "rejected" | "unavailable";

export type CallResult<T = unknown> =
  | { ok: true; status: number; attempts: number; auth: string; data: T }
  | { ok: false; reason: Failure; status?: number; attempts: number };

type Fetch = typeof fetch;

export type Method = "GET" | "POST" | "PATCH";

export class KippsClient {
  private working: string | undefined;

  constructor(
    private cfg: NodConfig["kipps"],
    private env: KippsEnv,
    private guard: BudgetGuard,
    private fetcher: Fetch = fetch,
  ) {
    this.working = env.authStyle;
  }

  /** KIPPS_BASE_URL when set, else the host measured in S0 (config/nod.json kipps.base_url). */
  get baseUrl() {
    return this.env.baseUrl || this.cfg.base_url;
  }

  get configured() {
    return Boolean(this.baseUrl && this.env.apiKey);
  }

  /** The auth style that last worked, if any. */
  get auth() {
    return this.working;
  }

  /** Send one approved WhatsApp template. Never throws; the caller decides what a failure means (the card falls back to handover). */
  sendTemplate(t: Template, use: Use): Promise<CallResult> {
    return this.call("POST", this.cfg.paths.send_template, use, t, this.cfg.send_template_attempts);
  }

  /** One call to any Kipps path, tried once (Contacts, ./contacts-api.ts). The path and body come from config, never from a guest. */
  request(method: Method, path: string, use: Use, body?: unknown): Promise<CallResult> {
    return this.call(method, path, use, body, 1);
  }

  /** Read the wallet. A numeric balance found in the answer is recorded with the guard. */
  async wallet(use: Use = "measurements"): Promise<CallResult<{ balance: number | null }>> {
    const r = await this.call("GET", this.cfg.paths.wallet, use, undefined, 1);
    if (!r.ok) return r;
    const balance = findBalance(r.data);
    if (balance !== null) this.guard.record(balance, "wallet");
    return { ...r, data: { balance } };
  }

  /** Does the key work, and with which auth style (S0)? */
  credentialTest(use: Use = "measurements"): Promise<CallResult> {
    return this.call("GET", this.cfg.paths.credential_test, use, undefined, 1);
  }

  private styles() {
    const all = this.cfg.auth;
    const first = all.find((s) => s.name === this.working);
    return first ? [first, ...all.filter((s) => s !== first)] : all;
  }

  private headers(style: NodConfig["kipps"]["auth"][number]) {
    const fill = (v: string) => v.replace("{key}", this.env.apiKey ?? "").replace("{org}", this.env.orgId ?? "");
    return Object.fromEntries(Object.entries(style.headers).map(([k, v]) => [k, fill(v)]));
  }

  private async call(method: Method, path: string, use: Use, body: unknown, attempts: number): Promise<CallResult> {
    if (!this.configured) return { ok: false, reason: "not_configured", attempts: 0 };
    const allowed = this.guard.allow(use);
    if (!allowed.ok) return { ok: false, reason: "budget", attempts: 0 };
    const url = `${this.baseUrl.replace(/\/$/, "")}${path}`;
    let last: CallResult = { ok: false, reason: "unavailable", attempts: 0 };
    for (let n = 1; n <= attempts; n++) {
      const r = await this.attempt(method, url, body, n);
      if ("retry" in r) last = { ok: false, reason: "unavailable", status: r.status, attempts: n };
      else return r;
    }
    return last;
  }

  /** One attempt across the auth styles. A timeout, a network error or a 5xx asks for a retry; everything else is final. */
  private async attempt(method: string, url: string, body: unknown, n: number): Promise<CallResult | { retry: true; status?: number }> {
    let refused = 0;
    for (const style of this.styles()) {
      const res = await this.once(method, url, style, body);
      if (!res) return { retry: true };
      if (res.status === 401 || res.status === 403) {
        refused = res.status;
        continue;
      }
      if (res.status === 402) {
        this.guard.record(0, "insufficient_credits");
        return { ok: false, reason: "insufficient_credits", status: 402, attempts: n };
      }
      if (res.ok) {
        this.working = style.name;
        return { ok: true, status: res.status, attempts: n, auth: style.name, data: await readJson(res) };
      }
      if (res.status < 500) return { ok: false, reason: "rejected", status: res.status, attempts: n };
      return { retry: true, status: res.status };
    }
    return { ok: false, reason: "unauthorized", status: refused, attempts: n };
  }

  private async once(method: string, url: string, style: NodConfig["kipps"]["auth"][number], body: unknown): Promise<Response | null> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.cfg.timeout_ms);
    try {
      return await this.fetcher(url, {
        method,
        headers: { ...this.headers(style), ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: ctl.signal,
      });
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/** The first numeric balance-like field in a wallet answer: balance, credits, credit_balance or available, at any depth. */
export function findBalance(data: unknown): number | null {
  if (!data || typeof data !== "object") return null;
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    if (/^(balance|credits|credit_balance|available)$/.test(k)) {
      const n = typeof v === "string" ? Number(v) : v;
      if (typeof n === "number" && Number.isFinite(n)) return n;
    }
  }
  for (const v of Object.values(data as Record<string, unknown>)) {
    const n = findBalance(v);
    if (n !== null) return n;
  }
  return null;
}
