import { tx, type Db } from "@/src/db/open";
import type { EventLog } from "@/src/events/log";
import { newId } from "@/src/ids";
import type { Priority } from "@/src/policy/types";
import { canMove, isDecidable, WAITING, WITH_PERSON, type Outcome, type State } from "./machine";

// Escalations in the SQLite file. Every move is checked against ./machine.ts, written in one transaction with its event,
// and carries the time the next SLA step is due, so a restarted container picks the timers up from the table (D-N09).

export type Escalation = {
  id: string;
  type: string;
  priority: Priority;
  state: State;
  outcome: string | null;
  dedupe_key: string;
  booking_code: string | null;
  guest_lang: string;
  guest_text: string;
  ask_en: string;
  tried: string;
  fields: Record<string, string | number | null>;
  decision: Record<string, unknown>;
  fast_clock: boolean;
  missing: string[];
  ladder_step: number;
  sent_at: string | null;
  next_due_at: string | null;
  choice: string | null;
  decided_at: string | null;
  decided_by: string | null;
  created_at: string;
  updated_at: string;
};

export type NewEscalation = Pick<Escalation, "type" | "priority" | "dedupe_key"> &
  Partial<Pick<Escalation, "booking_code" | "guest_lang" | "guest_text" | "ask_en" | "tried" | "fields" | "decision" | "fast_clock">>;

type Row = Omit<Escalation, "fields" | "decision" | "missing" | "fast_clock"> & {
  fields: string;
  decision: string;
  missing: string;
  fast_clock: number;
};

const parse = (r: Row): Escalation => ({
  ...r,
  fields: JSON.parse(r.fields),
  decision: JSON.parse(r.decision),
  missing: JSON.parse(r.missing),
  fast_clock: r.fast_clock === 1,
});

const COLUMNS = new Set([
  "outcome", "ladder_step", "sent_at", "next_due_at", "choice", "decided_at", "decided_by", "missing", "fields", "ask_en", "tried", "guest_text",
]);

export class EscalationStore {
  private dueStmt?: ReturnType<Db["prepare"]>;

  constructor(
    readonly db: Db,
    readonly log: EventLog,
    readonly now: () => Date = () => new Date(),
  ) {}

  open(e: NewEscalation): Escalation {
    const at = this.now().toISOString();
    const id = newId("esc");
    return tx(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO escalations (id, type, priority, state, dedupe_key, booking_code, guest_lang, guest_text, ask_en, tried,
             fields, decision, fast_clock, created_at, updated_at)
           VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          e.type,
          e.priority,
          e.dedupe_key,
          e.booking_code ?? null,
          e.guest_lang ?? "en",
          e.guest_text ?? "",
          e.ask_en ?? "",
          e.tried ?? "",
          JSON.stringify(e.fields ?? {}),
          JSON.stringify(e.decision ?? {}),
          e.fast_clock ? 1 : 0,
          at,
          at,
        );
      this.log.append({ kind: "escalation.draft", booking_code: e.booking_code, ref: id, data: { type: e.type, priority: e.priority } });
      return this.get(id)!;
    });
  }

  get(id: string): Escalation | null {
    const r = this.db.prepare("SELECT * FROM escalations WHERE id = ?").get(id) as Row | undefined;
    return r ? parse(r) : null;
  }

  /** Requests not settled yet, in the shape the policy engine reads for duplicates (Facts.open). One that ran out to a final
   *  default (a decline) is settled: no manager can decide it any more, so it must not block the same ask later (D121). Nor must
   *  one that ran out to a person at the desk: a guest who asks for a person again, or reports danger again, is handed over again (D132). */
  openList(): { id: string; type: string; key: string }[] {
    const rows = this.db
      .prepare("SELECT id, type, dedupe_key AS key, state, outcome FROM escalations WHERE state NOT IN ('closed', 'executed') ORDER BY created_at, rowid")
      .all() as { id: string; type: string; key: string; state: State; outcome: string | null }[];
    return rows
      .filter((r) => r.state !== "expired" || (isDecidable(r.state, r.outcome) && r.outcome !== WITH_PERSON))
      .map(({ id, type, key }) => ({ id, type, key }));
  }

  /** Requests waiting for a manager's decision (isDecidable), oldest first: what a manager who asks the bot is shown (D36). */
  decidable(): Escalation[] {
    const states = [...WAITING, "expired"];
    const rows = this.db.prepare(`SELECT * FROM escalations WHERE state IN (${states.map(() => "?").join(", ")}) ORDER BY created_at, rowid`).all(...states) as Row[];
    return rows.map(parse).filter((e) => isDecidable(e.state, e.outcome));
  }

  /** The newest escalation for a booking, for check_status when the agent has no escalation id. */
  latestFor(bookingCode: string): Escalation | null {
    const r = this.db
      .prepare("SELECT * FROM escalations WHERE booking_code = ? ORDER BY created_at DESC, rowid DESC LIMIT 1")
      .get(bookingCode.trim().toUpperCase()) as Row | undefined;
    return r ? parse(r) : null;
  }

  /** Every escalation for a booking, newest first: the requests whose decision the guest may not have heard yet (X13, D90). */
  forBooking(bookingCode: string): Escalation[] {
    const rows = this.db.prepare("SELECT * FROM escalations WHERE booking_code = ? ORDER BY created_at DESC, rowid DESC").all(bookingCode.trim().toUpperCase()) as Row[];
    return rows.map(parse);
  }

  /** When an event of this kind was last logged for the escalation, or null. */
  lastEventAt(id: string, kind: string): string | null {
    const r = this.db.prepare("SELECT at FROM events WHERE ref = ? AND kind = ? ORDER BY at DESC, id DESC LIMIT 1").get(id, kind) as { at: string } | undefined;
    return r?.at ?? null;
  }

  /** An escalation stopped at incomplete with this dedupe key: the agent's next call fills it instead of opening another. */
  incompleteFor(key: string): Escalation | null {
    const r = this.db.prepare("SELECT * FROM escalations WHERE dedupe_key = ? AND state = 'incomplete' ORDER BY created_at DESC LIMIT 1").get(key) as Row | undefined;
    return r ? parse(r) : null;
  }

  /** The newest escalation with this dedupe key, in any state (a reopened request is opened once: src/followup/reopen.ts). */
  byKey(key: string): Escalation | null {
    const r = this.db.prepare("SELECT * FROM escalations WHERE dedupe_key = ? ORDER BY created_at DESC, rowid DESC LIMIT 1").get(key) as Row | undefined;
    return r ? parse(r) : null;
  }

  /** Was an event of this kind logged for the escalation (for example kipps.handover when its card could not be delivered)? */
  hasEvent(id: string, kind: string): boolean {
    return Boolean(this.db.prepare("SELECT 1 FROM events WHERE ref = ? AND kind = ? LIMIT 1").get(id, kind));
  }

  /** Escalations whose next SLA step is due at or before `at`, oldest first. */
  due(at: Date): Escalation[] {
    // Runs on every timer tick, so the statement is compiled once.
    this.dueStmt ??= this.db.prepare(
      `SELECT * FROM escalations WHERE next_due_at IS NOT NULL AND next_due_at <= ? AND state IN (${WAITING.map(() => "?").join(", ")})
       ORDER BY next_due_at`,
    );
    const rows = this.dueStmt.all(at.toISOString(), ...WAITING) as Row[];
    return rows.map(parse);
  }

  /** Move to a new state, with optional column changes, and log `escalation.<state>`. Throws on a move the machine forbids. */
  move(id: string, to: State, patch: Partial<Escalation> = {}, data: Record<string, string | number | boolean | null> = {}): Escalation {
    return tx(this.db, () => {
      const cur = this.get(id);
      if (!cur) throw new Error(`no escalation ${id}`);
      if (cur.state !== to && !canMove(cur.state, to, cur.outcome)) throw new Error(`escalation ${id} cannot move from ${cur.state} to ${to}`);
      this.write(id, to, patch);
      this.log.append({ kind: `escalation.${to}`, booking_code: cur.booking_code, ref: id, data: { from: cur.state, ...data } });
      return this.get(id)!;
    });
  }

  /** Change columns without a state move (the ladder step counter, the next due time). */
  patch(id: string, patch: Partial<Escalation>): Escalation {
    const cur = this.get(id);
    if (!cur) throw new Error(`no escalation ${id}`);
    this.write(id, cur.state, patch);
    return this.get(id)!;
  }

  /** A manager's decision. Only a waiting request, or an expired one that stays open, can be decided; the SLA timer stops. */
  decide(id: string, d: { outcome: Outcome; by: string; choice?: string | null }): Escalation {
    return tx(this.db, () => {
      const cur = this.get(id);
      if (!cur) throw new Error(`no escalation ${id}`);
      if (!isDecidable(cur.state, cur.outcome)) throw new Error(`escalation ${id} is ${cur.state} and cannot be decided`);
      return this.move(
        id,
        "decided",
        { outcome: d.outcome, choice: d.choice ?? null, decided_by: d.by, decided_at: this.now().toISOString(), next_due_at: null },
        { outcome: d.outcome, choice: d.choice ?? null, by: d.by },
      );
    });
  }

  private write(id: string, state: State, patch: Partial<Escalation>) {
    const sets = ["state = ?", "updated_at = ?"];
    const vals: (string | number | null)[] = [state, this.now().toISOString()];
    for (const [k, v] of Object.entries(patch)) {
      if (!COLUMNS.has(k)) throw new Error(`escalation column ${k} cannot be patched`);
      sets.push(`${k} = ?`);
      vals.push(k === "missing" || k === "fields" ? JSON.stringify(v) : (v as string | number | null));
    }
    this.db.prepare(`UPDATE escalations SET ${sets.join(", ")} WHERE id = ?`).run(...vals, id);
  }
}
