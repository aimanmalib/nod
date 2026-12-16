import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { migrate, openDb } from "@/src/db/open";
import { migrations } from "@/src/db/migrations";
import { world } from "./pms-fixture";

// The schema can only grow: no step drops or rebuilds a table (a rebuild deletes child rows), a second run changes nothing,
// and data on the volume survives a restart.

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "nod-db-"));
  dirs.push(d);
  return d;
};
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const counts = (db: ReturnType<typeof openDb>) =>
  Object.fromEntries(
    ["rooms", "bookings", "waivers", "payments", "events", "schema_migrations"].map((t) => [
      t,
      (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n,
    ]),
  );

describe("migrations", () => {
  test("no step drops a table or renames one into place", () => {
    for (const m of migrations) {
      expect(m.sql, `migration ${m.id}`).not.toMatch(/DROP\s+TABLE/i);
      expect(m.sql, `migration ${m.id}`).not.toMatch(/RENAME\s+TO/i);
    }
    const src = readdirSync("src/db").map((f) => readFileSync(join("src/db", f), "utf8")).join("\n");
    expect(src).not.toMatch(/DROP\s+TABLE\s+(IF\s+EXISTS\s+)?\w/i);
  });

  test("ids are unique and increasing", () => {
    const ids = migrations.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort((a, b) => a - b)).toEqual(ids);
  });

  test("a second run applies nothing and keeps every row", () => {
    const { db, pms } = world();
    pms.recordWaiver("NOD-0001", "minibar", 120);
    const before = counts(db);
    expect(migrate(db)).toEqual([]);
    expect(counts(db)).toEqual(before);
  });

  test("a failing step rolls back and is not recorded", () => {
    const db = openDb(":memory:");
    const bad = { id: 99, name: "bad", sql: "CREATE TABLE IF NOT EXISTS t99 (a); INSERT INTO nowhere VALUES (1);" };
    expect(() => migrate(db, [...migrations, bad])).toThrow();
    expect(db.prepare("SELECT 1 FROM schema_migrations WHERE id = 99").get()).toBeUndefined();
    expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 't99'").get()).toBeUndefined();
  });
});

describe("the file on the volume", () => {
  test("a restart keeps stays, changes and events, and does not seed again", () => {
    const path = join(tmp(), "data", "nod.db");
    const a = world(path);
    a.pms.moveRoom("NOD-0001", "104", "ac");
    a.pay.charge("NOD-0001", 900, "pickup");
    const before = counts(a.db);
    a.db.close();

    const b = world(path);
    expect(counts(b.db)).toEqual(before);
    expect(b.pms.booking("NOD-0001")?.room).toBe("104");
    expect(b.log.list().filter((e) => e.kind === "pms.seeded")).toHaveLength(1);
    b.db.close();
  });
});
