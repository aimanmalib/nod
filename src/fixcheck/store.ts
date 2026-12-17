import { tx, type Db } from "@/src/db/open";
import type { EventLog } from "@/src/events/log";
import { QuestionStore, type Question } from "@/src/followup/questions";

// «Is it working now?» after a manager approved a room move or a repair (JG8, D34, config/nod.json fix_check). One row per
// request in fix_checks; scheduling, claiming and sending are shared with the satisfaction question (src/followup/questions.ts).
// The guest's Yes / No arrives through record_fix_check; a No reopens the request once (src/followup/reopen.ts), and the
// new request's id is kept here so a second No changes nothing.

export type Answer = "yes" | "no";
export type FixCheck = Question & { answer: Answer | null; answered_at: string | null; reopened_id: string | null };

export class FixCheckStore extends QuestionStore<FixCheck> {
  constructor(db: Db, log: EventLog, now: () => Date = () => new Date()) {
    super(db, log, "fix_checks", "fixcheck", now);
  }

  /** The guest's answer. Only a question that was actually sent can be answered; a later answer replaces the earlier one. */
  answer(id: string, answer: Answer): { ok: true; check: FixCheck } | { ok: false; error: "no_question" } {
    return tx(this.db, () => {
      const c = this.get(id);
      if (!c || c.send_status !== "sent") return { ok: false, error: "no_question" } as const;
      this.db.prepare("UPDATE fix_checks SET answer = ?, answered_at = ? WHERE escalation_id = ?").run(answer, this.now().toISOString(), id);
      this.log.append({ kind: "fixcheck.answered", booking_code: c.booking_code, ref: id, data: { answer, replaced: c.answer !== null } });
      return { ok: true, check: this.get(id)! } as const;
    });
  }

  reopened(id: string, reopenedId: string) {
    this.db.prepare("UPDATE fix_checks SET reopened_id = ? WHERE escalation_id = ?").run(reopenedId, id);
  }
}
