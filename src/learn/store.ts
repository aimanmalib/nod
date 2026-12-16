import type { NodConfig } from "@/src/config/schema";
import { tx, type Db } from "@/src/db/open";
import type { EventLog } from "@/src/events/log";
import { newId } from "@/src/ids";
import { normalize, type Known } from "./match";

// Teach once (PRD §5.6): an answer a manager typed for a new question, saved for the next guest who asks the same thing.
// Rows live in the learned_answers table of the one SQLite file. Revoking keeps the row (revoked_at, revoked_by) so the
// event log and the board can still say what was taught and when; only active rows are matched.

export type Learned = {
  id: string;
  question_en: string;
  question_norm: string;
  answer_en: string;
  topic: string | null;
  escalation_id: string | null;
  taught_by: string;
  created_at: string;
  revoked_at: string | null;
  revoked_by: string | null;
};

export type Teach = { question_en: string; answer_en: string; topic?: string | null; escalation_id?: string | null; by: string };

const COLS = "id, question_en, question_norm, answer_en, topic, escalation_id, taught_by, created_at, revoked_at, revoked_by";

export class LearnStore {
  constructor(
    private db: Db,
    private log: EventLog,
    private learn: NodConfig["learn"],
    private now: () => Date = () => new Date(),
  ) {}

  /** Save a manager's answer. The same question (same words after normalising) replaces the older active answer. */
  teach(t: Teach): Learned {
    const question_en = t.question_en.trim();
    const answer_en = t.answer_en.trim();
    if (!question_en || !answer_en) throw new Error("a learned answer needs a question and an answer");
    const question_norm = normalize(question_en, this.learn.stopwords);
    return tx(this.db, () => {
      for (const old of this.active().filter((a) => a.question_norm === question_norm)) this.revoke(old.id, `replaced:${t.by}`);
      const id = newId("learn");
      this.db
        .prepare(
          `INSERT INTO learned_answers (id, question_en, question_norm, answer_en, topic, escalation_id, taught_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, question_en, question_norm, answer_en, t.topic?.trim().toLowerCase() || null, t.escalation_id ?? null, t.by, this.now().toISOString());
      this.log.append({ kind: "learn.saved", ref: t.escalation_id ?? id, data: { id, by: t.by, topic: t.topic ?? null } });
      return this.get(id)!;
    });
  }

  /** Stop using an answer (from /board, with the admin token). False when there is no such active answer. */
  revoke(id: string, by: string): boolean {
    const r = this.db
      .prepare("UPDATE learned_answers SET revoked_at = ?, revoked_by = ? WHERE id = ? AND revoked_at IS NULL")
      .run(this.now().toISOString(), by, id);
    if (!r.changes) return false;
    this.log.append({ kind: "learn.revoked", ref: id, data: { by } });
    return true;
  }

  get(id: string): Learned | null {
    return (this.db.prepare(`SELECT ${COLS} FROM learned_answers WHERE id = ?`).get(id) as Learned | undefined) ?? null;
  }

  /** Every answer, newest first, revoked ones included (the board shows both). */
  list(): Learned[] {
    return this.db.prepare(`SELECT ${COLS} FROM learned_answers ORDER BY created_at DESC, rowid DESC`).all() as Learned[];
  }

  active(): Learned[] {
    return this.db.prepare(`SELECT ${COLS} FROM learned_answers WHERE revoked_at IS NULL ORDER BY created_at, rowid`).all() as Learned[];
  }
}

/** What answer_lookup matches against: the property FAQ first, then the active learned answers. */
export function knownAnswers(faq: readonly Known[], learned: LearnStore): Known[] {
  return [
    ...faq.map((f) => ({ ...f, source: "faq" as const })),
    // Learned answers match on their words only (Jaccard on question_en): a broad topic the agent chose must not answer every question.
    ...learned.active().map((a) => ({ id: a.id, question_en: a.question_en, answer_en: a.answer_en, source: "learned" as const })),
  ];
}
