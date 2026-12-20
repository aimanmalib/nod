import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { migrations } from "@/src/db/migrations";
import { openDb } from "@/src/db/open";
import { ladderFor } from "@/src/escalation/sla";
import { runFunction } from "@/src/kipps/functions";
import { PhoneBook } from "@/src/kipps/phonebook";
import { deskCtx, GUEST, PRIMARY, settle } from "./kipps-fixture";

// Z9 (D92): a restart in the middle of a request keeps the guest's number. On 20 December a deploy restarted the server while a
// human request was open; the number lived only in memory, so the request expired 71 s later without the guest being told and
// the contact change was skipped (`no_contact`). The number now sits in SQLite (guest_phones) next to the request.

const file = () => join(mkdtempSync(join(tmpdir(), "nod-phones-")), "nod.db");

const refund = { type: "refund", booking_code: "NOD-0002", amount: "2500", currency: "INR", reason: "tour cancelled", ask_en: "Refund the tour", lang: "en" };

describe("guest numbers across a restart", () => {
  test("a request opened before a restart still reaches the guest after it", async () => {
    const path = file();
    const a = deskCtx({ path });
    const r = await runFunction(a.ctx, "request_action", { ...refund, phone: GUEST });
    await r.later?.();
    const id = String(r.body.escalation_id);
    expect(a.calls.some((c) => c.body?.to === PRIMARY.phone)).toBe(true);
    a.w.db.close();

    // A new process on the same file: nothing carried over in memory.
    const b = deskCtx({ path });
    expect(b.ctx.phones.get(id)).toBe(GUEST);
    const esc = b.ctx.store.get(id)!;
    const ladder = ladderFor(esc.priority, b.ctx.nod.sla);
    b.clock.t += ladder[ladder.length - 1].at_min * 60_000;
    b.ctx.sla.tick();
    await settle();
    expect(b.calls.filter((c) => c.body?.to === GUEST).length).toBeGreaterThan(0);
    const skipped = b.ctx.log.list().filter((e) => e.kind === "kipps.guest_update_skipped" && e.ref === id);
    expect(skipped).toHaveLength(0);
    b.w.db.close();
  });

  test("the book reads, replaces and forgets one number per request; no number in the event log", () => {
    const db = openDb(":memory:");
    db.prepare(
      "INSERT INTO escalations (id, type, priority, state, dedupe_key, created_at, updated_at) VALUES ('esc_a', 'refund', 'P2', 'new', 'k', 'x', 'x')",
    ).run();
    const book = new PhoneBook(db);
    expect(book.get("esc_a")).toBeUndefined();
    book.set("esc_a", GUEST).set("esc_a", PRIMARY.phone);
    expect(book.get("esc_a")).toBe(PRIMARY.phone);
    expect(book.delete("esc_a")).toBe(true);
    expect(book.delete("esc_a")).toBe(false);
    book.set("esc_a", GUEST);
    db.prepare("DELETE FROM escalations WHERE id = 'esc_a'").run();
    expect(book.get("esc_a")).toBeUndefined();
    const events = db.prepare("SELECT data FROM events").all() as { data: string }[];
    expect(events.every((e) => !String(e.data).includes(GUEST.slice(-6)))).toBe(true);
  });

  test("the migration adds a table and rebuilds none", () => {
    const step = migrations.find((m) => m.name === "guest_phones")!;
    expect(step.sql).toMatch(/CREATE TABLE IF NOT EXISTS guest_phones/);
    expect(step.sql).not.toMatch(/DROP TABLE|ALTER TABLE \w+ RENAME/i);
    expect(migrations.filter((m) => /DROP TABLE/i.test(m.sql))).toEqual([]);
  });
});
