import { createHmac, timingSafeEqual } from "node:crypto";
import type { Db } from "@/src/db/open";
import type { Escalation } from "./store";

// The short code on a decision card (Q3, D100): the manager replies «approve 4821» in the bot's chat instead of opening the
// link. code = HMAC-SHA256(NOD_LINK_SECRET, "reply:" + request id + ":" + expiry), first four bytes, last `digits` decimal digits.
// It expires like the link (config/nod.json links.ttl_min, counted from the first card), works once (a used code is a row in
// link_uses, the table that spends links), and a request takes at most decide_reply.wrong_max wrong codes. The code is never
// logged or stored: the server computes it again when a reply arrives.

export type CodeRule = { secret: string; digits: number; ttlMin: number };

/** When the request's code stops working: the first card's time (or the request's) + the link lifetime. */
export const codeUntil = (esc: Pick<Escalation, "sent_at" | "created_at">, ttlMin: number) =>
  Date.parse(esc.sent_at ?? esc.created_at) + ttlMin * 60_000;

export function replyCode(secret: string, id: string, until: number, digits: number): string {
  const n = createHmac("sha256", secret).update(`reply:${id}:${until}`).digest().readUInt32BE(0);
  return String(n % 10 ** digits).padStart(digits, "0");
}

/** The code printed on this request's cards. */
export const codeFor = (esc: Escalation, r: CodeRule) => replyCode(r.secret, esc.id, codeUntil(esc, r.ttlMin), r.digits);

/** Compare without leaking how many leading digits matched. */
export function sameCode(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function wrongTries(db: Db, id: string): number {
  const r = db.prepare("SELECT wrong FROM reply_codes WHERE escalation_id = ?").get(id) as { wrong: number } | undefined;
  return r?.wrong ?? 0;
}

export function addWrong(db: Db, id: string, now: Date): number {
  db.prepare(
    `INSERT INTO reply_codes (escalation_id, wrong, updated_at) VALUES (?, 1, ?)
     ON CONFLICT(escalation_id) DO UPDATE SET wrong = wrong + 1, updated_at = excluded.updated_at`,
  ).run(id, now.toISOString());
  return wrongTries(db, id);
}

/** Spend the request's code; false when it was spent before. Run inside the decision's transaction. */
export function spendCode(db: Db, id: string, by: string, now: Date): boolean {
  const nonce = `reply:${id}`;
  if (db.prepare("SELECT 1 FROM link_uses WHERE nonce = ?").get(nonce)) return false;
  db.prepare("INSERT INTO link_uses (nonce, escalation_id, manager_id, used_at) VALUES (?, ?, ?, ?)").run(nonce, id, by, now.toISOString());
  return true;
}
