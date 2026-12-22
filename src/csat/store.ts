import { tx, type Db } from "@/src/db/open";
import type { EventLog } from "@/src/events/log";
import { QuestionStore, type NewQuestion, type Question } from "@/src/followup/questions";

// The satisfaction question asked once after a request is closed (PRD §3.2 G-c, config/nod.json csat). One row per request in
// csat_surveys (scheduling, claiming and sending are shared with the fix check: src/followup/questions.ts), scored when the
// agent passes the guest's 1–5 answer to record_csat. No phone number here (D-N11).

export type Survey = Question & { score: number | null; scored_at: string | null };

/** `send_detail` of a question asked as a line in the chat; a template send keeps the template name there. */
const IN_CHAT = "in_chat";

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

export class CsatStore extends QuestionStore<Survey> {
  constructor(db: Db, log: EventLog, now: () => Date = () => new Date()) {
    super(db, log, "csat_surveys", "csat", now);
  }

  /** Ask in the chat instead of (or, with `afterTemplate`, although Kipps accepted) the template. True once per request, and
   *  never once a score is in; the timer finds the question claimed and sends no template after it. */
  askInChat(s: NewQuestion, afterTemplate: boolean): boolean {
    return tx(this.db, () => {
      this.schedule(s);
      const q = this.get(s.escalation_id)!;
      if (q.score !== null || q.send_detail === IN_CHAT) return false;
      if (q.sent_at && (q.send_status === null || q.send_status === "sent") && !afterTemplate) return false;
      this.db.prepare("UPDATE csat_surveys SET sent_at = ? WHERE escalation_id = ?").run(this.now().toISOString(), s.escalation_id);
      this.finish(s.escalation_id, "sent", IN_CHAT);
      return true;
    });
  }

  /** Questions asked at or after `since` that still wait for a number, newest first. */
  open(since: Date): Survey[] {
    return this.db
      .prepare("SELECT * FROM csat_surveys WHERE send_status = 'sent' AND score IS NULL AND sent_at >= ? ORDER BY sent_at DESC")
      .all(since.toISOString()) as Survey[];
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
