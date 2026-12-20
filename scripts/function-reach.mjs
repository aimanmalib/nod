// npm run live:reach -- --db <copy of nod.db> --until <ISO time> [--write] — has Kipps ever delivered each API function?
// The ungated functions of kipps/functions.json, counted in the server's function_calls before --until (W3e attempt 3, D76).
// Read from a copy of the database only (no Kipps call, no credits). --write saves evidence/live/<YYYYMMDD>-function-reach.json
// (date of --until). Names, counts, times and status codes only.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { functionReach, reachRows } from "../src/live/reach.ts";

const at = (p) => new URL(`../${p}`, import.meta.url);
const { values: a } = parseArgs({ options: { db: { type: "string" }, until: { type: "string" }, write: { type: "boolean", default: false } } });
const fail = (msg) => {
  console.error(msg);
  process.exit(2);
};
const until = a.until && new Date(a.until);
if (!until || Number.isNaN(until.getTime())) fail("--until <ISO time> is required: calls at or after it are left out");
if (!a.db) fail("--db <copy of the server's nod.db> is required (docs/LIVE-RUN.md, Read it back)");

const expected = JSON.parse(readFileSync(at("kipps/functions.json"), "utf8"))
  .functions.filter((f) => f.gate === null)
  .map((f) => f.name);
const db = new DatabaseSync(a.db, { readOnly: true });
const rows = reachRows(db, until.toISOString());
db.close();

const out = {
  question: "Which of the agent's API functions has Kipps ever delivered to the server?",
  measured_at: new Date().toISOString(),
  until: until.toISOString(),
  ...functionReach(expected, rows),
  note: "Counted from the server's function_calls table; every call that reaches the function route is recorded, and a wrong path secret is logged. A function with no row has never reached the server. Counts include probes and smoke tests; last_chat_call is the last call that carried a guest or manager number, which only a Kipps chat sends. Names, times and status codes only.",
};
console.log(JSON.stringify(out, null, 2));
if (a.write) {
  mkdirSync(at("evidence/live/"), { recursive: true });
  writeFileSync(at(`evidence/live/${until.toISOString().slice(0, 10).replace(/-/g, "")}-function-reach.json`), JSON.stringify(out, null, 2) + "\n");
}
