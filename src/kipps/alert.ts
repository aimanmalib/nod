import type { AlertToken } from "@/src/config/alert-schema";
import { needLabel, oneLine } from "@/src/escalation/card";
import { isWaiting } from "@/src/escalation/machine";
import type { Escalation } from "@/src/escalation/store";
import { maskPhones } from "@/src/events/mask";
import { cardInput, isJudge } from "./cards";
import type { Ctx } from "./desk";
import { fill } from "./texts";

// The alert to the duty manager's own WhatsApp (T4, D138). Meta refuses the card templates sent from the hotel's number, so
// the server also calls the webhook of the Kipps workflow nod-manager-alert, whose WhatsApp Notification step writes to the
// manager from Kipps' own number: when the card is sent and again some minutes later (config/nod.json kipps.alert.at_min).
// The timer looks at waiting requests only, so a decision stops the next alert, and the event log is the memory of what was
// tried, so a restart neither repeats nor forgets one. A judge plays the manager in the chat: no alert to a real phone.
// «alert.sent» means Kipps accepted the call, not that the message arrived. A failed alert never touches the SLA ladder.

const KINDS = ["alert.sent", "alert.failed", "alert.skipped"] as const;
const DAY_MS = 24 * 60 * 60_000;

/** What the alert says about the request: its kind, then the agent's English line unless that is the guest's own text. */
export function alertWhat(ctx: Ctx, esc: Escalation): string {
  const plain = (s: string) => oneLine(s).toLowerCase();
  const own = plain(esc.guest_text);
  const ask = !esc.ask_en || plain(esc.ask_en) === own ? "" : oneLine(maskPhones(esc.ask_en).replace(/(https?:\/\/|www\.)\S+/gi, ""));
  const max = ctx.nod.kipps.alert.ask_chars;
  const short = ask.length > max ? `${ask.slice(0, max - 1).trimEnd()}…` : ask;
  return [needLabel(esc.priority, esc.type), short].filter(Boolean).join(": ");
}

/** The webhook body: the contact is the manager; the request travels in the contact's custom fields. */
export function alertBody(ctx: Ctx, esc: Escalation, to: string, manager: string) {
  const vars: Record<AlertToken, string> = {
    room: oneLine(cardInput(ctx, esc, "").room) || ctx.nod.card.unknown_room,
    what: alertWhat(ctx, esc),
    ref: esc.id,
  };
  const custom_fields = Object.fromEntries(Object.entries(ctx.nod.kipps.alert.fields).map(([k, v]) => [k, fill(v, vars)]));
  return { phone: to, first_name: manager, custom_fields };
}

/** Is it within the hours in which Kipps delivers these notices? */
export function alertHour(ctx: Ctx, at: Date): boolean {
  const { from, to, timezone } = ctx.nod.kipps.alert.hours;
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
  return t >= from && t < to;
}

const handled = (ctx: Ctx, id: string, atMin: number) =>
  Boolean(
    ctx.db
      .prepare(`SELECT 1 FROM events WHERE ref = ? AND kind IN (${KINDS.map(() => "?").join(", ")}) AND json_extract(data, '$.at_min') = ? LIMIT 1`)
      .get(id, ...KINDS, atMin),
  );

const triedToday = (ctx: Ctx) =>
  (
    ctx.db.prepare("SELECT COUNT(*) AS n FROM events WHERE kind IN ('alert.sent', 'alert.failed') AND at > ?").get(new Date(ctx.now().getTime() - DAY_MS).toISOString()) as {
      n: number;
    }
  ).n;

/** The alert minute that is due for this request now, or null. An older minute that was missed is not made up for. */
export function dueMinute(ctx: Ctx, esc: Escalation): number | null {
  if (!esc.sent_at || !isWaiting(esc.state) || isJudge(ctx, esc.booking_code)) return null;
  const { at_min, late_max_min } = ctx.nod.kipps.alert;
  const age = (ctx.now().getTime() - Date.parse(esc.sent_at)) / 60_000;
  const due = at_min.filter((m) => age >= m && age < m + late_max_min).at(-1);
  return due === undefined || handled(ctx, esc.id, due) ? null : due;
}

/** Send every alert that is due. Returns the ids of the requests an alert was tried for. */
export async function tickAlerts(ctx: Ctx): Promise<string[]> {
  const cfg = ctx.nod.kipps.alert;
  const m = ctx.managers.primary;
  if (!cfg.enabled || !m || !ctx.client.configured) return [];
  const tried: string[] = [];
  for (const { id } of ctx.store.decidable()) {
    // Read again: a decision may have come in while the alert before this one was on its way.
    const esc = ctx.store.get(id);
    const at_min = esc && dueMinute(ctx, esc);
    if (!esc || at_min === null) continue;
    const log = (kind: (typeof KINDS)[number], data: Record<string, string | number | null>) =>
      ctx.log.append({ kind, booking_code: esc.booking_code, ref: esc.id, data: { at_min, ...data } });
    const stop = !alertHour(ctx, ctx.now()) ? "outside_hours" : triedToday(ctx) >= cfg.max_per_day ? "daily_limit" : null;
    if (stop) {
      log("alert.skipped", { reason: stop });
      continue;
    }
    const r = await ctx.client.request("POST", fill(cfg.path, { campaign: cfg.campaign_id }), cfg.credit_use, alertBody(ctx, esc, m.phone, m.name));
    log(r.ok ? "alert.sent" : "alert.failed", { manager: m.id, status: r.status ?? null, ...(r.ok ? {} : { reason: r.reason }) });
    tried.push(esc.id);
  }
  return tried;
}

const slot = globalThis as typeof globalThis & { __nodAlerts?: ReturnType<typeof setInterval> };

/** Start the server's alert timer once. A tick that is still sending is not overtaken by the next. Tests call tickAlerts. */
export function startAlerts(ctx: Ctx) {
  if (slot.__nodAlerts) return;
  let busy = false;
  const run = () => {
    if (busy) return;
    busy = true;
    tickAlerts(ctx)
      .catch((e: unknown) => ctx.log.append({ kind: "alert.tick_failed", data: { error: e instanceof Error ? e.message : String(e) } }))
      .finally(() => {
        busy = false;
      });
  };
  run();
  slot.__nodAlerts = setInterval(run, ctx.nod.kipps.alert.poll_ms);
  slot.__nodAlerts.unref?.();
}
