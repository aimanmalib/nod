import { tx, type Db } from "@/src/db/open";
import type { EventLog } from "@/src/events/log";
import { newId } from "@/src/ids";

// The follow-up outbox (D-N16). When config/nod.json sla.runner is "n8n", a fired SLA ladder step does not send anything: the
// message it would have sent is written here, an n8n flow reads it from GET /api/followup/due, sends it through Kipps and
// reports back on POST /api/followup/ack. The ladder itself (which step, when, which state) stays in src/escalation/sla.ts,
// so the server and n8n never disagree about what is due. Rows hold no phone number (D-N11).

export type Recipient = { kind: "manager"; id: string } | { kind: "guest"; id: string };

export type NewItem = {
  escalation_id: string;
  action: string;
  kind: "template" | "call";
  recipient: Recipient;
  template_name?: string | null;
  params?: string[];
};

export type Item = {
  id: string;
  escalation_id: string;
  action: string;
  kind: "template" | "call";
  recipient: Recipient;
  template_name: string | null;
  params: string[];
  created_at: string;
  acked_at: string | null;
  ack_status: "sent" | "failed" | null;
  ack_detail: string | null;
};

type Row = Omit<Item, "recipient" | "params"> & { recipient_kind: Recipient["kind"]; recipient_id: string; params: string };

const parse = (r: Row): Item => {
  const { recipient_kind, recipient_id, params, ...rest } = r;
  return { ...rest, recipient: { kind: recipient_kind, id: recipient_id }, params: JSON.parse(params) };
};

export type Ack = { ok: true; item: Item; already: boolean } | { ok: false; error: "not_found" };

export class FollowupOutbox {
  constructor(
    private db: Db,
    private log: EventLog,
    private now: () => Date = () => new Date(),
  ) {}

  queue(n: NewItem): Item {
    const id = newId("fu");
    const at = this.now().toISOString();
    tx(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO followup_outbox (id, escalation_id, action, kind, recipient_kind, recipient_id, template_name, params, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, n.escalation_id, n.action, n.kind, n.recipient.kind, n.recipient.id, n.template_name ?? null, JSON.stringify(n.params ?? []), at);
      this.log.append({
        kind: "followup.queued",
        ref: n.escalation_id,
        data: { item: id, action: n.action, kind: n.kind, recipient: n.recipient.kind, ...(n.recipient.kind === "manager" ? { manager: n.recipient.id } : {}) },
      });
    });
    return this.get(id)!;
  }

  get(id: string): Item | undefined {
    const r = this.db.prepare("SELECT * FROM followup_outbox WHERE id = ?").get(id) as Row | undefined;
    return r && parse(r);
  }

  /** Steps not yet reported back, oldest first. */
  open(limit: number): Item[] {
    const rows = this.db.prepare("SELECT * FROM followup_outbox WHERE acked_at IS NULL ORDER BY created_at, rowid LIMIT ?").all(limit) as Row[];
    return rows.map(parse);
  }

  /** Record what n8n did with one step. A second report for the same step changes nothing and says so. */
  ack(id: string, sent: boolean, detail?: string): Ack {
    return tx(this.db, () => {
      const item = this.get(id);
      if (!item) return { ok: false, error: "not_found" } as const;
      if (item.acked_at) return { ok: true, item, already: true } as const;
      const status = sent ? "sent" : "failed";
      const clean = detail ? detail.slice(0, 200) : null;
      this.db.prepare("UPDATE followup_outbox SET acked_at = ?, ack_status = ?, ack_detail = ? WHERE id = ?").run(this.now().toISOString(), status, clean, id);
      this.log.append({
        kind: sent ? "followup.sent" : "followup.failed",
        ref: item.escalation_id,
        data: { item: id, action: item.action, kind: item.kind, ...(clean ? { detail: clean } : {}) },
      });
      return { ok: true, item: this.get(id)!, already: false } as const;
    });
  }
}
