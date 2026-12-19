// npm run live:escalation -- --db <copy of nod.db> --since <ISO start of the run> [--id <request id>] [--write] [--tag <name>]
// One full escalation of the live run (docs/LIVE-RUN.md step 4, W3e): when the guest asked, the request opened and went to the duty
// manager, the manager decided, and the guest got the answer by writing again. Read from a copy of the server's database only (no
// Kipps call, no credits); steps are config/live-run.json `escalation.steps`, matching in src/live/escalation.ts. --write saves
// evidence/live/<YYYYMMDD>-escalation.json: step names, times, seconds after the ask and the request's type and outcome.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { checkSteps, escalationTimeline, pickRequest, requestRows } from "../src/live/escalation.ts";

const at = (p) => new URL(`../${p}`, import.meta.url);
const { values: a } = parseArgs({ options: { db: { type: "string" }, since: { type: "string" }, id: { type: "string" }, tag: { type: "string" }, write: { type: "boolean", default: false } } });
const fail = (msg) => {
  console.error(msg);
  process.exit(2);
};

const plan = JSON.parse(readFileSync(at("config/live-run.json"), "utf8"));
const steps = plan.escalation?.steps ?? [];
const problems = checkSteps(steps);
if (!steps.length || problems.length) fail(`config/live-run.json escalation.steps: ${problems.join("; ") || "none"}`);
const since = a.since && new Date(a.since);
if (!since || Number.isNaN(since.getTime())) fail("--since <ISO time the first message was sent> is required");
if (!a.db) fail("--db <copy of the server's nod.db> is required (docs/LIVE-RUN.md, Read it back)");

const db = new DatabaseSync(a.db, { readOnly: true });
const req = pickRequest(db, since.toISOString(), a.id);
if (!req) fail(a.id ? `no request ${a.id}` : `no request opened since ${since.toISOString()}`);
const from = new Date(Date.parse(req.created_at) - plan.window_slack_s * 1000).toISOString();
const rows = requestRows(db, req, from);
db.close();

const out = {
  question: "In the live run, how long did one request take from the guest's ask to the manager's decision and the answer back to the guest?",
  measured_at: new Date().toISOString(),
  since: since.toISOString(),
  ...escalationTimeline(req, steps, rows, plan.window_slack_s),
  note: "Times are from the server's event log and function_calls; no guest text, number or decision link is kept. The hotel and stay are fictional (judge mode).",
};
console.log(JSON.stringify(out, null, 2));
if (a.write) {
  mkdirSync(at("evidence/live/"), { recursive: true });
  const tag = a.tag ? `-${a.tag.replace(/[^a-z0-9-]/gi, "")}` : ""; // a second run on the same day keeps the first file (D74)
  writeFileSync(at(`evidence/live/${since.toISOString().slice(0, 10).replace(/-/g, "")}-escalation${tag}.json`), JSON.stringify(out, null, 2) + "\n");
}
