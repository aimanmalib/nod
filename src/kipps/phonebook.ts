import type { Db } from "@/src/db/open";

// Guest numbers by request id (Z9, D92; Menindih D-N11 "memory only"). The number is what lets the server tell the guest about a
// decision, save the guest's Kipps contact, ask the satisfaction question and reopen a repair. Held only in memory, a deploy or
// restart in the middle of a request lost it: on 20 December a human request expired 71 s after a deploy, the contact change
// was skipped (`no_contact`) and no outcome tag was added. The table lives in the nod-data volume next to the requests, never in
// git, events, logs or evidence; the retention purge (src/retention/purge.ts) deletes every row. Same shape as the Map it replaces
// (get / has / set / delete), so callers did not change.

export class PhoneBook {
  constructor(private readonly db: Db, private readonly now: () => Date = () => new Date()) {}

  get(escalationId: string): string | undefined {
    const r = this.db.prepare("SELECT phone FROM guest_phones WHERE escalation_id = ?").get(escalationId) as { phone: string } | undefined;
    return r?.phone;
  }

  has(escalationId: string): boolean {
    return this.get(escalationId) !== undefined;
  }

  set(escalationId: string, phone: string): this {
    this.db
      .prepare(
        `INSERT INTO guest_phones (escalation_id, phone, created_at) VALUES (?, ?, ?)
         ON CONFLICT(escalation_id) DO UPDATE SET phone = excluded.phone`,
      )
      .run(escalationId, phone, this.now().toISOString());
    return this;
  }

  delete(escalationId: string): boolean {
    return Number(this.db.prepare("DELETE FROM guest_phones WHERE escalation_id = ?").run(escalationId).changes) > 0;
  }

  /** Every number gone (retention purge). Returns how many were deleted. */
  clear(): number {
    return Number(this.db.prepare("DELETE FROM guest_phones").run().changes);
  }
}
