import { tx, type Db } from "@/src/db/open";
import type { EventLog } from "@/src/events/log";

// The satisfaction question asked once after a request is closed (PRD §3.2 G-c, config/nod.json csat). One row per request in
// csat_surveys: scheduled in the same transaction that closes the request, claimed (sent_at) before the template goes out so a
// restart never asks twice, and scored when the agent passes the guest's 1–5 answer to record_csat. No phone number here (D-N11).

export type Survey = {
  escalation_id: string;
  booking_code: string | null;
  guest_lang: string;
  due_at: string;
  sent_at: string | null;
  send_status: "sent" | "failed" | "skipped" | null;
  send_detail: string | null;
  score: number | null;
  scored_at: string | null;
  created_at: string;
};

export type Summary = { asked: number; answered: number; median: number | null };

/** A whole number from 1 to 5, given as a number or as text; anything else is null. */
export function parseScore(v: unknown): number | null {
  const s = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
  return /^[1-5]$/.test(s) ? Number(s) : null;
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export class CsatStore {
  constructor(
    private db: Db,
    private log: EventLog,
    private now: () => Date = () => new Date(),
  ) {}

  get(id: string): Survey | null {
    return (this.db.prepare("SELECT * FROM csat_surveys WHERE escalation_id = ?").get(id) as Survey | undefined) ?? null;
  }

  /** Ask once, at `dueAt`. A second call for the same request changes nothing (a request closes only once). */
  schedule(s: { escalation_id: string; booking_code: string | null; guest_lang: string; due_at: string }): boolean {
    const r = this.db
      .prepare("INSERT OR IGNORE INTO csat_surveys (escalation_id, booking_code, guest_lang, due_at, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(s.escalation_id, s.booking_code, s.guest_lang, s.due_at, this.now().toISOString());
    if (!r.changes) return false;
    this.log.append({ kind: "csat.scheduled", booking_code: s.booking_code, ref: s.escalation_id, data: { due_at: s.due_at } });
    return true;
  }

  /** Surveys due now and not yet claimed, oldest first. */
  due(limit = 50): Survey[] {
    return this.db
      .prepare("SELECT * FROM csat_surveys WHERE sent_at IS NULL AND due_at <= ? ORDER BY due_at LIMIT ?")
      .all(this.now().toISOString(), limit) as Survey[];
  }

  /** Take one survey for sending. Only the first caller gets true, so the question goes out at most once. */
  claim(id: string): boolean {
    return this.db.prepare("UPDATE csat_surveys SET sent_at = ? WHERE escalation_id = ? AND sent_at IS NULL").run(this.now().toISOString(), id).changes === 1;
  }

  /** What happened to the claimed question: sent, failed at Kipps, or skipped (no number in memory). */
  finish(id: string, status: NonNullable<Survey["send_status"]>, detail: string | null) {
    const s = this.get(id);
    this.db.prepare("UPDATE csat_surveys SET send_status = ?, send_detail = ? WHERE escalation_id = ?").run(status, detail?.slice(0, 200) ?? null, id);
    const kind = status === "sent" ? "csat.sent" : status === "failed" ? "csat.failed" : "csat.skipped";
    this.log.append({ kind, booking_code: s?.booking_code ?? null, ref: id, data: detail ? { detail: detail.slice(0, 200) } : {} });
  }

  /** The guest's answer. Only a question that was actually sent can be answered; a later answer replaces the earlier one. */
  score(id: string, score: number): { ok: true; survey: Survey; replaced: boolean } | { ok: false; error: "no_survey" } {
    return tx(this.db, () => {
      const s = this.get(id);
      if (!s || s.send_status !== "sent") return { ok: false, error: "no_survey" } as const;
      this.db.prepare("UPDATE csat_surveys SET score = ?, scored_at = ? WHERE escalation_id = ?").run(score, this.now().toISOString(), id);
      this.log.append({ kind: "csat.recorded", booking_code: s.booking_code, ref: id, data: { score, replaced: s.score !== null } });
      return { ok: true, survey: this.get(id)!, replaced: s.score !== null } as const;
    });
  }

  /** For the board's KPI: questions sent, answers given, median score. */
  summary(): Summary {
    const asked = (this.db.prepare("SELECT COUNT(*) AS n FROM csat_surveys WHERE send_status = 'sent'").get() as { n: number }).n;
    const scores = (this.db.prepare("SELECT score FROM csat_surveys WHERE score IS NOT NULL").all() as { score: number }[]).map((r) => r.score);
    return { asked, answered: scores.length, median: median(scores) };
  }
}
