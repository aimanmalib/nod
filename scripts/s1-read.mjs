// npm run s1:read -- --db <copy of nod.db> [--since <ISO>] [--write]
// Spike S1 (D36): did the sender's WhatsApp number reach Nod's API functions? Reads the function_calls table of a copy of the
// server's database (docs/LIVE-RUN.md «Read it back» shows the copy) and, with --write, saves evidence/spikes/S1.json. Only
// counts are written: no number, no guest text, no id from Kipps.
import { readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { summariseS1 } from "../src/live/s1.ts";
import { summariseTiming } from "../src/live/timing.ts";

const { values: a } = parseArgs({ options: { db: { type: "string" }, since: { type: "string" }, write: { type: "boolean", default: false } } });
if (!a.db) {
  console.error("--db <copy of the server's nod.db> is required");
  process.exit(2);
}
const since = a.since ? new Date(a.since).toISOString() : "1970-01-01T00:00:00.000Z";
const db = new DatabaseSync(a.db, { readOnly: true });
const cols = db.prepare("PRAGMA table_info(function_calls)").all().map((c) => c.name);
const pick = ["fn", "sender", ...["sender_from", "ms"].filter((c) => cols.includes(c))].join(", ");
const calls = cols.includes("sender") ? db.prepare(`SELECT ${pick} FROM function_calls WHERE at >= ? ORDER BY id`).all(since) : [];
db.close();
const s = summariseS1(calls);
const file = new URL("../evidence/spikes/S1.json", import.meta.url);
const prev = JSON.parse(readFileSync(file, "utf8"));
const result = {
  ...prev,
  measured_at: new Date().toISOString(),
  since,
  status: s.passed === null ? "pending" : "measured",
  passed: s.passed,
  found: s,
  // How fast Nod answered every call in the window (D55); the limit is config/live-run.json function_ms_limit.
  server_ms: summariseTiming(calls, JSON.parse(readFileSync(new URL("../config/live-run.json", import.meta.url), "utf8")).function_ms_limit),
};
console.log(JSON.stringify(result, null, 2));
if (a.write) writeFileSync(file, JSON.stringify(result, null, 2) + "\n");
