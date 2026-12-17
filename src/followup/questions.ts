import type { Db } from "@/src/db/open";
import type { EventLog } from "@/src/events/log";

// One follow-up question to the guest after a request closed: the satisfaction question (csat_surveys, src/csat) and the
// «Is it working now?» fix check (fix_checks, src/fixcheck). Both live in a table with the same first columns: scheduled in
// the transaction that closes the request, claimed (sent_at) before the template goes out so a restart never asks twice, and
// finished with what Kipps said. The answer columns differ and stay in each store. No phone number here (D-N11).

export type Question = {
  escalation_id: string;
  booking_code: string | null;
  guest_lang: string;
  due_at: string;
  sent_at: string | null;
  send_status: "sent" | "failed" | "skipped" | null;
  send_detail: string | null;
  created_at: string;
};

export type NewQuestion = Pick<Question, "escalation_id" | "booking_code" | "guest_lang" | "due_at">;

export class QuestionStore<Q extends Question = Question> {
  constructor(
    protected db: Db,
    protected log: EventLog,
    /** The SQLite table; also fixed in code, never from input. */
    protected table: "csat_surveys" | "fix_checks",
    /** Event kinds are <prefix>.scheduled, <prefix>.sent, <prefix>.failed and <prefix>.skipped. */
    protected prefix: string,
    protected now: () => Date = () => new Date(),
  ) {}

  get(id: string): Q | null {
    return (this.db.prepare(`SELECT * FROM ${this.table} WHERE escalation_id = ?`).get(id) as Q | undefined) ?? null;
  }

  /** Ask once, at `due_at`. A second call for the same request changes nothing (a request closes only once). */
  schedule(s: NewQuestion): boolean {
    const r = this.db
      .prepare(`INSERT OR IGNORE INTO ${this.table} (escalation_id, booking_code, guest_lang, due_at, created_at) VALUES (?, ?, ?, ?, ?)`)
      .run(s.escalation_id, s.booking_code, s.guest_lang, s.due_at, this.now().toISOString());
    if (!r.changes) return false;
    this.log.append({ kind: `${this.prefix}.scheduled`, booking_code: s.booking_code, ref: s.escalation_id, data: { due_at: s.due_at } });
    return true;
  }

  /** Questions due now and not yet claimed, oldest first. */
  due(limit = 50): Q[] {
    return this.db
      .prepare(`SELECT * FROM ${this.table} WHERE sent_at IS NULL AND due_at <= ? ORDER BY due_at LIMIT ?`)
      .all(this.now().toISOString(), limit) as Q[];
  }

  /** Take one question for sending. Only the first caller gets true, so the question goes out at most once. */
  claim(id: string): boolean {
    return this.db.prepare(`UPDATE ${this.table} SET sent_at = ? WHERE escalation_id = ? AND sent_at IS NULL`).run(this.now().toISOString(), id).changes === 1;
  }

  /** What happened to the claimed question: sent, failed at Kipps, or skipped (no number in memory). */
  finish(id: string, status: NonNullable<Question["send_status"]>, detail: string | null) {
    const s = this.get(id);
    this.db.prepare(`UPDATE ${this.table} SET send_status = ?, send_detail = ? WHERE escalation_id = ?`).run(status, detail?.slice(0, 200) ?? null, id);
    this.log.append({ kind: `${this.prefix}.${status}`, booking_code: s?.booking_code ?? null, ref: id, data: detail ? { detail: detail.slice(0, 200) } : {} });
  }
}
