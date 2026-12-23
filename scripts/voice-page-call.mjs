// Reads back one call started with «Take the call» on the decision page (docs/LIVE-RUN.md, "Call from the decision page").
// npm run voice:page -- --sheet <file> --db <copy of nod.db> [--write]
//   Reads only: no Kipps call, no credits. The sheet's fields are PageCallSheet in src/live/voice-test.ts; unknown ones are refused.
//   The start of the call, the decision and who made it come from the server's rows. --write saves
//   evidence/voice/<YYYYMMDD>-browser-call.json when the call passed and -page-call-attempt-<try>.json when it did not: the
//   first name is what the public texts may cite, so a failed call never gets it. A file is never overwritten.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { escalationTimeline, pickRequest, requestRows } from "../src/live/escalation.ts";
import { checkPageSheet, scorePageCall, scoreVoiceTest, untilCallEnd } from "../src/live/voice-test.ts";

const at = (p) => new URL(`../${p}`, import.meta.url);
const text = { type: "string" };
const { values: a } = parseArgs({ options: { sheet: text, db: text, write: { type: "boolean", default: false } } });
const fail = (msg) => {
  console.error(msg);
  process.exit(2);
};
if (!a.sheet || !a.db) fail("--sheet <file> and --db <copy of the server's nod.db> are required");
const sheet = JSON.parse(readFileSync(a.sheet, "utf8"));
const problems = checkPageSheet(sheet);
if (problems.length) fail(`sheet: ${problems.join("; ")}`);
const plan = JSON.parse(readFileSync(at("config/live-run.json"), "utf8"));

const db = new DatabaseSync(a.db, { readOnly: true });
const req = pickRequest(db, "", sheet.id);
if (!req) fail(`no request ${sheet.id}`);
const started = db.prepare("SELECT at FROM events WHERE kind = 'voice.web_started' AND ref = ? ORDER BY id LIMIT 1").get(sheet.id);
if (!started) fail("nobody pressed «Take the call» on this request");
const { decided_by, decided_at } = db.prepare("SELECT decided_by, decided_at FROM escalations WHERE id = ?").get(sheet.id);
const room = db.prepare("SELECT room FROM bookings WHERE code = ?").get(req.booking_code ?? "")?.room ?? "";
const rows = requestRows(db, req, req.created_at);
db.close();

const call = { from: started.at, to: new Date(sheet.ended_at).toISOString() };
if (call.to <= call.from) fail("ended_at is not after the start of the call");
const during = untilCallEnd(rows, call);
const voice = scoreVoiceTest({ timeline: escalationTimeline(req, plan.page_call.steps, during, plan.window_slack_s), decided_by, calls: during.calls, call });
const result = scorePageCall({ sheet, voice, room, decided_at, calls: rows.calls });
const out = {
  question: "Does «Take the call» on the decision page read the request out, and does the spoken answer close it?",
  kind: "a call in the browser, started from the decision page; no phone number was used and no phone rang",
  measured_at: new Date().toISOString(),
  voice_agent: "Nod Duty Call",
  manager_voice: `a recorded text-to-speech line (${plan.voice_test.clip.file}), not a person`,
  call: { ...call, seconds: Math.round((Date.parse(call.to) - Date.parse(call.from)) / 1000) },
  try: sheet.try,
  web_call_status: sheet.web_call_status,
  ...result,
  ask: sheet.ask,
  credits: sheet.credits,
  transcript: sheet.transcript,
  source: "Start of the call, function calls and decision: the server's event log, function_calls and escalations. End of the call, transcript, credits and what the guest read in the chat: the tester. guest_told needs both: the server's answer carried the decision, and the tester read it in the chat.",
  note: "The same person played guest and duty manager; the hotel, the guest and the stay are fictional.",
};
console.log(JSON.stringify(out, null, 2));
if (a.write) {
  const day = call.from.slice(0, 10).replace(/-/g, "");
  const file = `evidence/voice/${day}-${result.passed ? "browser-call" : `page-call-attempt-${sheet.try}`}.json`;
  if (existsSync(at(file))) fail(`${file} exists; it is not overwritten.`);
  writeFileSync(at(file), JSON.stringify(out, null, 2) + "\n");
}
