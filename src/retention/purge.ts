import retentionRaw from "@/config/retention.json";
import { tx, type Db } from "@/src/db/open";
import type { EventLog } from "@/src/events/log";

// Judge data retention (PRD §5.11, D29): after the results, the text guests and judges typed is wiped. What stays is the shape of
// each request (type, priority, state, outcome, times, and the structural fields listed in config/retention.json) so the board
// and the event log keep their counts. Wiped: guest_text, ask_en, tried, every other key of fields (question_en, issue, reason,
// ask, location …), the template slots of every follow-up (they copy the ask), and taught answers (question and answer; the
// answer was typed by whoever acted as manager, often a judge), and every stored guest number (guest_phones, Z9, D92). Called by POST
// /api/admin/purge, which the host monitor (scripts/monitor.mjs) sends once on config/monitor.json `purge_at`. Running it
// twice changes nothing the second time.

export type PurgeResult = { escalations: number; learned: number; followups: number; phones: number };

type Retention = { keep_fields: string[]; pending_followup_detail: string };

export function retentionConfig(raw: unknown = retentionRaw): Retention {
  const r = raw as Partial<Retention>;
  if (!Array.isArray(r.keep_fields) || !r.keep_fields.every((k) => typeof k === "string") || typeof r.pending_followup_detail !== "string")
    throw new Error("config/retention.json: keep_fields (strings) and pending_followup_detail (string) are required");
  return { keep_fields: r.keep_fields, pending_followup_detail: r.pending_followup_detail };
}

/** fields with every non-structural key blanked; null when nothing changes. */
export function blankFields(json: string, keep: ReadonlySet<string>): string | null {
  const fields = JSON.parse(json) as Record<string, unknown>;
  let changed = false;
  for (const [k, v] of Object.entries(fields)) {
    if (keep.has(k) || v === "" || v === null) continue;
    fields[k] = "";
    changed = true;
  }
  return changed ? JSON.stringify(fields) : null;
}

export function purgeGuestText(db: Db, log: EventLog, now: Date, cfg: Retention = retentionConfig()): PurgeResult {
  const at = now.toISOString();
  const keep = new Set(cfg.keep_fields);
  return tx(db, (): PurgeResult => {
    const rows = db.prepare("SELECT id, guest_text, ask_en, tried, fields FROM escalations").all() as
      { id: string; guest_text: string; ask_en: string; tried: string; fields: string }[];
    const set = db.prepare("UPDATE escalations SET guest_text = '', ask_en = '', tried = '', fields = ?, updated_at = ? WHERE id = ?");
    let escalations = 0;
    for (const r of rows) {
      const fields = blankFields(r.fields, keep);
      if (!fields && !r.guest_text && !r.ask_en && !r.tried) continue;
      set.run(fields ?? r.fields, at, r.id);
      escalations++;
    }
    // A follow-up's template slots copy the ask; one still waiting would now go out empty, so it is closed instead of sent.
    const fu = db.prepare("SELECT id, params, acked_at FROM followup_outbox").all() as { id: string; params: string; acked_at: string | null }[];
    const setFu = db.prepare(
      "UPDATE followup_outbox SET params = ?, acked_at = COALESCE(acked_at, ?), ack_status = COALESCE(ack_status, 'failed'), ack_detail = COALESCE(ack_detail, ?) WHERE id = ?",
    );
    let followups = 0;
    for (const f of fu) {
      const params = (JSON.parse(f.params) as unknown[]).map(() => "");
      const blank = JSON.stringify(params);
      if (blank === f.params && f.acked_at) continue;
      setFu.run(blank, at, cfg.pending_followup_detail, f.id);
      followups++;
    }
    // A taught answer is matched on the guest's question and was typed by the acting manager: both go, and it is revoked.
    const learned = Number(db
      .prepare(
        `UPDATE learned_answers SET question_en = '', question_norm = '', answer_en = '',
           revoked_at = COALESCE(revoked_at, ?), revoked_by = COALESCE(revoked_by, 'retention')
         WHERE question_en <> '' OR question_norm <> '' OR answer_en <> ''`,
      )
      .run(at).changes);
    // The numbers kept so a restart mid-request could still reach the guest (src/kipps/phonebook.ts): none is needed any more.
    const phones = Number(db.prepare("DELETE FROM guest_phones").run().changes);
    log.append({ kind: "retention.purged", data: { escalations, learned, followups, phones } });
    return { escalations, learned, followups, phones };
  });
}
