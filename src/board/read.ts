import type { Ctx } from "@/src/kipps/desk";
import { contactLink, isFinal, outcomeLabel } from "@/src/kipps/contacts";
import { median } from "@/src/csat/store";
import { maskPhones } from "@/src/events/mask";
import type { Summary } from "@/src/csat/store";
import { isDecidable } from "@/src/escalation/machine";
import { ladderFor } from "@/src/escalation/sla";
import type { Escalation } from "@/src/escalation/store";
import { suiteRecall, type Recall } from "./evidence";

// What /board shows (PRD §5.10, §3.1 item 8), read from the same SQLite file the functions and the SLA timer write: requests
// waiting for a manager with their next ladder step, requests a person decided, requests the desk settled by itself, the KPIs
// and the tail of the event log. Read only. Public page, so no guest name, number or free text from the chat: the room,
// the booking code (fictional stays) and the English one-line ask the agent wrote, with phone-like digits masked.

export type Lane = "waiting" | "decided";

export type Item = {
  id: string;
  type: string;
  priority: string;
  booking_code: string | null;
  room: string;
  ask: string;
  state: Escalation["state"];
  fast_clock: boolean;
  sent_at: string | null;
  /** The ladder's actions for this priority and how many have fired, for the rail on a waiting card. */
  ladder: string[];
  step: number;
  /** The next ladder step and when it is due, while a manager can still decide. */
  next: { action: string; due_at: string } | null;
  /** The outcome word once the request is final or decided: approved, changed, declined, taken_over, answered, expired. */
  outcome: string | null;
  decided_at: string | null;
  /** Seconds from the card being sent to a person's decision (null when nobody decided). */
  human_s: number | null;
  /** The tag to look for on the guest's Kipps contact, and the page to look in, once the request is final. */
  contact: { tag: string; url: string } | null;
};

export type Settled = { id: number; at: string; type: string; booking_code: string | null };
export type Tail = { id: number; at: string; kind: string; booking_code: string | null };

export type Kpis = {
  /** Requests the desk settled itself, out of all requests that were either settled or sent to a manager. */
  self: { settled: number; asked: number; pct: number | null };
  /** Median seconds from card to a person's decision, over every request a person decided. */
  human_median_s: number | null;
  human_n: number;
  csat: Summary;
  /** Escalation recall of the scenario suite, from evidence/ (null when no suite file is bundled). */
  recall: Recall | null;
  /** Last wallet reading this server saw (null: the API has no wallet endpoint; evidence/credits.json). */
  credits: { balance: number; at: string } | null;
};

/** Earlier test runs kept off the lanes (config/nod.json board, Z9 and T12): newest first, at most lane_max shown. `unanswered` counts,
 *  over all `n`, the ones nobody answered. `before` and `after_min` are the two rules in force, null when a rule is off. */
export type Archive = { before: string | null; after_min: number | null; n: number; unanswered: number; items: Item[] };

export type Board = {
  now: string;
  waiting: Item[];
  decided: Item[];
  archive: Archive | null;
  settled: Settled[];
  events: Tail[];
  kpis: Kpis;
  last_event: number;
};

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** One request as the board shows it. */
export function item(ctx: Ctx, esc: Escalation): Item {
  const ladder = ladderFor(esc.priority, ctx.nod.sla);
  const step = ladder[esc.ladder_step];
  const waiting = isDecidable(esc.state, esc.outcome);
  const b = esc.booking_code ? ctx.pms.booking(esc.booking_code) : undefined;
  const human = Boolean(esc.decided_at && esc.sent_at);
  const ask = esc.ask_en || str(esc.fields.question_en ?? esc.fields.issue ?? esc.fields.reason);
  return {
    id: esc.id,
    type: esc.type,
    priority: esc.priority,
    booking_code: esc.booking_code,
    room: b?.room ?? str(esc.fields.room ?? esc.fields.location),
    ask: clip(maskPhones(ask), ctx.nod.board.ask_chars),
    state: esc.state,
    fast_clock: esc.fast_clock,
    sent_at: esc.sent_at,
    ladder: ladder.map((l) => l.action),
    step: esc.ladder_step,
    next: waiting && step && esc.next_due_at ? { action: step.action, due_at: esc.next_due_at } : null,
    outcome: outcomeLabel(esc) ?? (esc.decided_at ? (esc.choice === "answered" ? "answered" : esc.outcome) : null),
    decided_at: esc.decided_at,
    human_s: human ? Math.max(0, Math.round((Date.parse(esc.decided_at!) - Date.parse(esc.sent_at!)) / 1000)) : null,
    contact: isFinal(esc) ? contactLink(ctx.nod.kipps.contacts, esc) : null,
  };
}

/** Which lane a request sits in, or null while it is still a draft the agent is filling (no card sent yet). */
export function laneOf(esc: Escalation): Lane | null {
  if (isDecidable(esc.state, esc.outcome)) return "waiting";
  if (esc.state === "draft" || esc.state === "incomplete") return null;
  return "decided";
}

/** A judge-mode request nobody answered, `min` minutes after it ended. A guest's own request is never one, however old. */
export function isSpentTest(esc: Escalation, now: number, min: number | null): boolean {
  return min !== null && esc.fast_clock && esc.state === "expired" && now - Date.parse(esc.updated_at) >= min * 60_000;
}

type Row = string;

/** The whole board, newest first in every lane. Lane and tail lengths come from config/nod.json board. */
export function readBoard(ctx: Ctx): Board {
  const cfg = ctx.nod.board;
  const waiting: Item[] = [];
  const decided: Item[] = [];
  // A date still in the future archives nothing: only requests from before both the date and now are «earlier».
  const before = cfg.archive_before ? Math.min(Date.parse(cfg.archive_before), ctx.now().getTime()) : null;
  const after = cfg.judge_unanswered_after_min;
  const archive: Archive = { before: before === null ? null : new Date(before).toISOString(), after_min: after, n: 0, unanswered: 0, items: [] };
  const ids = ctx.db.prepare("SELECT id FROM escalations ORDER BY updated_at DESC, rowid DESC LIMIT ?").all(cfg.scan_max) as { id: string }[];
  for (const { id } of ids) {
    const esc = ctx.store.get(id);
    if (!esc) continue;
    const lane = laneOf(esc);
    const old = before !== null && Date.parse(esc.updated_at) < before;
    if (lane && (old || isSpentTest(esc, ctx.now().getTime(), after))) {
      archive.n++;
      if (esc.state === "expired") archive.unanswered++;
      if (archive.items.length < cfg.lane_max) archive.items.push(item(ctx, esc));
      continue;
    }
    if (lane === "waiting" && waiting.length < cfg.lane_max) waiting.push(item(ctx, esc));
    if (lane === "decided" && decided.length < cfg.lane_max) decided.push(item(ctx, esc));
  }
  // Oldest wait first: the request closest to its next step is on top.
  waiting.sort((a, b) => (a.next?.due_at ?? "~").localeCompare(b.next?.due_at ?? "~"));

  const decidedRows = ctx.db.prepare("SELECT data FROM events WHERE kind = 'desk.decided'").all() as { data: Row }[];
  let settledN = 0;
  let askedN = 0;
  for (const r of decidedRows) {
    const k = (JSON.parse(r.data) as { kind?: string }).kind;
    if (k === "auto") settledN++;
    if (k === "manager") askedN++;
  }
  const settled = (
    ctx.db
      .prepare("SELECT id, at, booking_code, data FROM events WHERE kind = 'desk.decided' AND json_extract(data, '$.kind') = 'auto' ORDER BY id DESC LIMIT ?")
      .all(cfg.lane_max) as { id: number; at: string; booking_code: string | null; data: Row }[]
  ).map((r) => ({ id: r.id, at: r.at, booking_code: r.booking_code, type: str((JSON.parse(r.data) as { type?: string }).type) }));

  const humanS = (
    ctx.db.prepare("SELECT sent_at, decided_at FROM escalations WHERE sent_at IS NOT NULL AND decided_at IS NOT NULL").all() as { sent_at: string; decided_at: string }[]
  ).map((r) => Math.max(0, Math.round((Date.parse(r.decided_at) - Date.parse(r.sent_at)) / 1000)));

  // node:sqlite rows have a null prototype, which React refuses to hand to a client component: copy into plain objects.
  const events = (ctx.db.prepare("SELECT id, at, kind, booking_code FROM events ORDER BY id DESC LIMIT ?").all(cfg.events_max) as Tail[]).map(
    (r) => ({ id: r.id, at: r.at, kind: r.kind, booking_code: r.booking_code }),
  );
  const total = settledN + askedN;
  const reading = ctx.guard.reading;
  return {
    now: ctx.now().toISOString(),
    waiting,
    decided,
    archive: archive.n ? archive : null,
    settled,
    events,
    last_event: events[0]?.id ?? 0,
    kpis: {
      self: { settled: settledN, asked: askedN, pct: total ? Math.round((settledN / total) * 100) : null },
      human_median_s: median(humanS),
      human_n: humanS.length,
      csat: ctx.csat.summary(),
      recall: suiteRecall(),
      credits: reading ? { balance: reading.balance, at: reading.at } : null,
    },
  };
}
