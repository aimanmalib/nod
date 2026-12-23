import type { HookConfig } from "@/src/config/alert-schema";
import type { CallResult } from "./client";
import type { Ctx } from "./desk";
import { fill, type Vars } from "./texts";

// What the manager's alert (./alert.ts) and the guest's notice (./guest-notice.ts) share: one contact posted to the webhook of
// a Kipps workflow, within hours and a daily limit. The event log is the memory: `<name>.sent`, `<name>.failed` and
// `<name>.skipped`, where «sent» means Kipps accepted the call, not that a message arrived.

export type HookName = "alert" | "notice";

const DAY_MS = 24 * 60 * 60_000;

/** Is it within the hours in which these messages may go out? */
export function withinHours({ from, to, timezone }: HookConfig["hours"], at: Date): boolean {
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
  return t >= from && t < to;
}

function triedToday(ctx: Ctx, name: HookName): number {
  const since = new Date(ctx.now().getTime() - DAY_MS).toISOString();
  return (ctx.db.prepare("SELECT COUNT(*) AS n FROM events WHERE kind IN (?, ?) AND at > ?").get(`${name}.sent`, `${name}.failed`, since) as { n: number }).n;
}

/** Why nothing may be sent now, or null. */
export const hookStop = (ctx: Ctx, name: HookName, cfg: HookConfig) =>
  !withinHours(cfg.hours, ctx.now()) ? "outside_hours" : triedToday(ctx, name) >= cfg.max_per_day ? "daily_limit" : null;

/** The contact's custom fields, with the {words} of the config filled in. */
export const hookFields = (fields: Record<string, string>, vars: Vars) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, fill(v, vars)]));

/** Post one contact to the workflow, once. */
export const postHook = (ctx: Ctx, cfg: HookConfig, contact: Record<string, unknown>): Promise<CallResult> =>
  ctx.client.request("POST", fill(cfg.path, { campaign: cfg.campaign_id }), cfg.credit_use, contact);
