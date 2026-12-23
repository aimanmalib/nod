// The trial of another model on the live agent (docs/LIVE-RUN.md, Model trial). Reads only: no Kipps call, no credits.
// npm run model:trial -- --sheet <file> --db <copy of nod.db>            prints KEEP (exit 0) or GO BACK (exit 3), with the reasons
// npm run model:trial -- --sheet <file> --db <copy of nod.db> --write    after the session, with left_on filled in: saves the
//   evidence as voice-note-<YYYYMMDD>-understood.json (kept) or -model-trial.json (not kept). It refuses a sheet whose left_on
//   does not match the verdict, and never overwrites a file.
// The sheet's fields are TrialSheet in src/live/model-trial.ts. It never holds the API key: unknown fields are refused.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { checkSheet, scoreTrial, trialFile } from "../src/live/model-trial.ts";
import { overlap } from "../src/live/voice-note.ts";

const at = (p) => new URL(`../${p}`, import.meta.url);
const { values: a } = parseArgs({ options: { sheet: { type: "string" }, db: { type: "string" }, write: { type: "boolean", default: false } } });
const fail = (msg) => {
  console.error(msg);
  process.exit(2);
};
if (!a.sheet || !a.db) fail("--sheet <file> and --db <copy of the server's nod.db> are required");
const live = JSON.parse(readFileSync(at("config/live-run.json"), "utf8"));
const plan = live.model_trial;
const sheet = JSON.parse(readFileSync(a.sheet, "utf8"));
const problems = checkSheet(sheet, plan);
if (problems.length) fail(`sheet: ${problems.join("; ")}`);

const first = sheet.note?.at ?? sheet.messages[0]?.at ?? sheet.ended_at;
const since = new Date(Date.parse(first) - live.window_slack_s * 1000).toISOString();
const db = new DatabaseSync(a.db, { readOnly: true });
const calls = db.prepare("SELECT at, fn, status, result, booking_code FROM function_calls WHERE at >= ? ORDER BY id").all(since);
const opened = db
  .prepare("SELECT created_at, json_extract(fields, '$.until_time') AS until_time FROM escalations WHERE created_at >= ?")
  .all(since);
db.close();

const heard = overlap(live.voice_note.text, sheet.note?.transcript ?? "");
const result = scoreTrial({ plan, notePlan: live.voice_note, sheet, calls, opened, slackS: live.window_slack_s, heard });
const out = {
  question: "With another model that takes audio, does the live agent understand a Hindi voice note, and does it still call the server for typed messages?",
  measured_at: new Date().toISOString(),
  session: { from: new Date(first).toISOString(), to: new Date(sheet.ended_at).toISOString() },
  chat: sheet.chat,
  model: sheet.model,
  key: sheet.key === "own" ? "an own key without billing; never written down here" : "none: the model is run by Kipps and billed in platform credits",
  daily_requests: sheet.daily_requests,
  billing_asked: sheet.billing_asked,
  voice_source: "tts",
  clip: "evidence/live/voice-note-clip.json",
  ...result,
  left_on: sheet.left_on,
  note: "Reply kinds, the daily limit and the note's transcript are read by the tester from the dashboard and the chat; calls and opened requests are from the server. Message texts are config/live-run.json model_trial. The guest and the requests are fictional.",
};
console.log(JSON.stringify(out, null, 2));
console.log(result.keep ? "KEEP the trial model" : `GO BACK to the model it ran on before: ${result.reasons.join("; ")}`);
if (a.write) {
  const want = result.keep ? "trial" : "before";
  if (sheet.left_on !== want) fail(`left_on is ${sheet.left_on}, but the verdict asks for ${want}; nothing written.`);
  const file = trialFile(out.session.from.slice(0, 10).replace(/-/g, ""), result.keep);
  if (existsSync(at(file))) fail(`${file} exists; it is not overwritten.`);
  writeFileSync(at(file), JSON.stringify(out, null, 2) + "\n");
}
process.exit(result.keep ? 0 : 3);
