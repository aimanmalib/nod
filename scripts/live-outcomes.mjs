// What the guest got back in a live run (docs/LIVE-RUN.md, "What the guest got back"). Reads only: no Kipps call, no credits.
// npm run live:outcomes -- --sheet <file> --db <copy of nod.db> [--tag rerun20] [--write]   the 20 messages, next to their score
//   (evidence/live/<YYYYMMDD>-<tag>.json, written first by live:read) as evidence/live/<YYYYMMDD>-<tag>-outcomes.json
// npm run live:outcomes -- --tamil --sheet <file> --db <copy> [--write]                     config/live-run.json tamil, as
//   evidence/live/<YYYYMMDD>-tamil.json
// The sheet's fields are OutcomeSheet in src/live/outcomes.ts; unknown fields are refused. A file is never overwritten.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { checkOutcomeSheet, guestOutcomes, scoreTamil } from "../src/live/outcomes.ts";

const at = (p) => new URL(`../${p}`, import.meta.url);
const { values: a } = parseArgs({
  options: { sheet: { type: "string" }, db: { type: "string" }, tag: { type: "string", default: "rerun20" }, tamil: { type: "boolean", default: false }, write: { type: "boolean", default: false } },
});
const fail = (msg) => {
  console.error(msg);
  process.exit(2);
};
if (!a.sheet || !a.db) fail("--sheet <file> and --db <copy of the server's nod.db> are required");
if (!/^[a-z0-9-]{1,20}$/.test(a.tag)) fail("--tag takes 1-20 of a-z, 0-9 and -");
const live = JSON.parse(readFileSync(at("config/live-run.json"), "utf8"));
const messages = a.tamil ? live.tamil.messages : live.messages;
const sheet = JSON.parse(readFileSync(a.sheet, "utf8"));
const problems = checkOutcomeSheet(sheet, messages);
if (problems.length) fail(`sheet: ${problems.join("; ")}`);
if (!sheet.messages.length) fail("sheet: no message was sent");

const first = sheet.messages[0].at;
const since = new Date(Date.parse(first) - live.window_slack_s * 1000).toISOString();
const db = new DatabaseSync(a.db, { readOnly: true });
const calls = db.prepare("SELECT at, fn, status, result, booking_code, sender, answered FROM function_calls WHERE at >= ? ORDER BY id").all(since);
const requests = db.prepare("SELECT id, created_at, booking_code, outcome, decided_at FROM escalations WHERE created_at >= ? ORDER BY created_at, id").all(since);
const replaced = db.prepare("SELECT at, booking_code FROM events WHERE kind = 'desk.judge_stay_replaced' AND at >= ? ORDER BY id").all(since);
db.close();

const day = new Date(first).toISOString().slice(0, 10).replace(/-/g, "");
const runFile = `${day}-${a.tag}.json`;
const result = guestOutcomes({ plan: live.outcomes, messages, sheet, calls, requests, replaced, slackS: live.window_slack_s });
if (!a.tamil && a.write) {
  if (!existsSync(at(`evidence/live/${runFile}`))) fail(`evidence/live/${runFile} is missing: run live:read --tag ${a.tag} --write first`);
  const run = new Map(JSON.parse(readFileSync(at(`evidence/live/${runFile}`), "utf8")).messages.map((m) => [m.id, m.called]));
  const off = result.messages.filter((m) => m.called.some((fn, i) => run.get(m.id)?.[i] !== fn)).map((m) => m.id);
  if (off.length) fail(`the sheet's times do not match ${runFile}: ${off.join(", ")}`);
}
const out = {
  question: a.tamil
    ? "On WhatsApp, does the live agent call the right function for three Tamil messages, and does it answer in Tamil?"
    : "In the run of the 20 messages, what did the guest get back, beyond which function was called?",
  ...(a.tamil ? {} : { run_file: runFile }),
  measured_at: new Date().toISOString(),
  window_utc: { from: new Date(first).toISOString(), to: new Date(sheet.ended_at).toISOString() },
  chat: sheet.chat,
  model: sheet.model,
  server_version: sheet.server_version,
  decide_within_s: live.outcomes.decide_within_s,
  ...(a.tamil ? scoreTamil(messages, result) : result),
  source: "Reply times and kinds: the tester, from the chat, at the tester's clock. Calls, requests and decisions: the server's function_calls and escalations. guest_told needs both: the server's answer carried the decision, and the tester read it in the chat.",
  note: "No guest text, number or link is kept. Message texts are in config/live-run.json. The same person played guest and duty manager; the hotel is fictional.",
};
console.log(JSON.stringify(out, null, 2));
if (a.write) {
  const file = a.tamil ? `evidence/live/${day}-tamil.json` : `evidence/live/${runFile.replace(".json", "-outcomes.json")}`;
  if (existsSync(at(file))) fail(`${file} exists; it is not overwritten.`);
  writeFileSync(at(file), JSON.stringify(out, null, 2) + "\n");
}
