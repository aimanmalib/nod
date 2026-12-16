import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { migrations, type Migration } from "./migrations";

// Opens the demo's SQLite file and brings its schema up to date. The file lives in NOD_DATA_DIR (the nod-data volume in the
// container, ./state on a laptop). Tests pass ":memory:" or a temporary path.

export type Db = DatabaseSync;

export const dbPath = (dir: string | undefined = process.env.NOD_DATA_DIR) => join(dir || "state", "nod.db");

/** Apply every step not yet recorded. Safe to call on every boot: a second run changes nothing. */
export function migrate(db: Db, steps: Migration[] = migrations): number[] {
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)");
  const done = new Set((db.prepare("SELECT id FROM schema_migrations").all() as { id: number }[]).map((r) => r.id));
  const applied: number[] = [];
  for (const step of [...steps].sort((a, b) => a.id - b.id)) {
    if (done.has(step.id)) continue;
    db.exec("BEGIN");
    try {
      db.exec(step.sql);
      db.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)").run(step.id, step.name, new Date().toISOString());
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    applied.push(step.id);
  }
  return applied;
}

export function openDb(path: string = dbPath()): Db {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON");
  if (path !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  migrate(db);
  return db;
}

/** Run fn in one transaction: every change it makes, and the events it logs, land together or not at all. */
export function tx<T>(db: Db, fn: () => T): T {
  if (db.isTransaction) return fn();
  db.exec("BEGIN");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
