import { tx, type Db } from "@/src/db/open";
import type { EventLog } from "@/src/events/log";

// Judge data retention (PRD §5.11): after the results, the text guests and judges typed is wiped. What stays is the shape of
// each request (type, priority, state, outcome, times) so the board and the event log keep their counts. Guest numbers are
// never stored (D-N11), so there is no number to delete. Called by POST /api/admin/purge, which the host monitor
// (scripts/monitor.mjs) sends once on config/monitor.json `purge_at`. Running it twice changes nothing the second time.

export type PurgeResult = { escalations: number; learned: number };

export function purgeGuestText(db: Db, log: EventLog, now: Date): PurgeResult {
  const at = now.toISOString();
  return tx(db, (): PurgeResult => {
    const escalations = Number(db
      .prepare(
        `UPDATE escalations SET guest_text = '', ask_en = '', tried = '', updated_at = ?
         WHERE guest_text <> '' OR ask_en <> '' OR tried <> ''`,
      )
      .run(at).changes);
    // A learned answer is matched on the guest's question: without it the answer cannot be used, so it is revoked as well.
    const learned = Number(db
      .prepare(
        `UPDATE learned_answers SET question_en = '', question_norm = '',
           revoked_at = COALESCE(revoked_at, ?), revoked_by = COALESCE(revoked_by, 'retention')
         WHERE question_en <> '' OR question_norm <> ''`,
      )
      .run(at).changes);
    log.append({ kind: "retention.purged", data: { escalations, learned } });
    return { escalations, learned };
  });
}
