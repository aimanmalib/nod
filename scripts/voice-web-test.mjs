// The browser test of the Kipps voice agent "Nod Duty Call" (docs/LIVE-RUN.md, Voice test). No phone is involved.
// npm run voice:test -- --open --try 1
//   Opens request number 1 of config/live-run.json `voice_test.tries` on the live server, through its own function route. It
//   refuses while another request waits, because a browser call names no request (D117). Prints the request id and the times
//   between which the call may run. The body carries no guest number, so no guest is messaged; the duty manager gets the card.
// npm run voice:test -- --db <copy of nod.db> --id <request id> --call-from <ISO> --call-to <ISO> --transcript <file> [--write]
//   Reads the result back from a copy of the server's database (no Kipps call). The transcript is a JSON list of
//   { "who": "agent" | "manager", "text": "..." } copied from the dashboard. --write saves evidence/voice/<YYYYMMDD>-web-test.json
//   when the test passed and -web-test-failed-<try>.json when it did not; a file that exists is never overwritten.
// Environment for --open: NOD_FN_SECRET (state/nod.env). It is part of the URL and is never printed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { escalationTimeline, pickRequest, requestRows } from "../src/live/escalation.ts";
import { callWindow, checkTranscript, scoreVoiceTest, untilCallEnd } from "../src/live/voice-test.ts";

const at = (p) => new URL(`../${p}`, import.meta.url);
const json = (p) => JSON.parse(readFileSync(at(p), "utf8"));
const text = { type: "string" };
const { values: a } = parseArgs({
  options: { open: { type: "boolean", default: false }, try: { type: "string", default: "1" }, site: text, db: text, id: text, "call-from": text, "call-to": text, transcript: text, write: { type: "boolean", default: false } },
});
const fail = (msg) => {
  console.error(msg);
  process.exit(2);
};
const plan = json("config/live-run.json");
const test = plan.voice_test;
const nod = json("config/nod.json");
const n = Number(a.try);
const request = test.tries[n - 1];
if (!request) fail(`--try must be 1 to ${test.tries.length}`);

if (a.open) await open();
else read();

async function open() {
  const secret = process.env.NOD_FN_SECRET;
  if (!secret) fail("NOD_FN_SECRET is not set; nothing opened.");
  if (nod.kipps.voice.embed.enabled) fail("config/nod.json: kipps.voice.embed is on, so a call from the dashboard decides nothing. Press «Take the call» on the decision page instead.");
  if (nod.kipps.voice.route !== "web_call" || !nod.sla.voice_enabled) fail("config/nod.json: the voice step must be on with route web_call.");
  const site = (a.site ?? json("kit.config.json").url ?? "").replace(/\/$/, "");
  if (!site) fail("--site <https://…> is required");
  const health = await (await fetch(`${site}/api/health`, { signal: AbortSignal.timeout(15_000) })).json();
  if (!health.ok) fail("The server is not healthy; nothing opened.");
  if (health.waiting !== 0) fail(`${health.waiting} request(s) already wait for a manager; nothing opened.`);
  const res = await fetch(`${site}/api/kipps/${secret}/request_action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => fail("The server did not answer; check /board before trying again."));
  const body = await res.json().catch(() => ({}));
  if (body.result !== "sent_to_manager") fail(`HTTP ${res.status}, result ${body.result ?? body.error ?? "none"}: no request went to the manager.`);
  const now = new Date().toISOString();
  const ladder = body.priority === "P0" ? nod.sla.ladder_p0 : nod.sla.ladder;
  console.log(JSON.stringify({ request_id: body.escalation_id, priority: body.priority, state: body.state, opened_at: now, ...callWindow(now, ladder, test.margin_min) }, null, 2));
}

function read() {
  if (!a.db || !a.id) fail("--db <copy of the server's nod.db> and --id <request id> are required");
  const time = (name) => {
    const d = a[name] && new Date(a[name]);
    if (!d || Number.isNaN(d.getTime())) fail(`--${name} <ISO time> is required`);
    return d.toISOString();
  };
  const call = { from: time("call-from"), to: time("call-to") };
  if (call.to <= call.from) fail("--call-to must be after --call-from");
  if (!a.transcript) fail("--transcript <file> is required");
  const transcript = JSON.parse(readFileSync(a.transcript, "utf8"));
  const problems = checkTranscript(transcript);
  if (problems.length) fail(`transcript: ${problems.join("; ")}`);

  const db = new DatabaseSync(a.db, { readOnly: true });
  const req = pickRequest(db, "", a.id);
  if (!req) fail(`no request ${a.id}`);
  const decided_by = db.prepare("SELECT decided_by FROM escalations WHERE id = ?").get(a.id).decided_by;
  const rows = untilCallEnd(requestRows(db, req, req.created_at), call);
  db.close();

  const result = scoreVoiceTest({ timeline: escalationTimeline(req, test.steps, rows, plan.window_slack_s), decided_by, calls: rows.calls, call });
  const out = {
    question: "Does a decision spoken to the Kipps voice agent close the waiting request?",
    kind: "web test call: the agent's test page in the Kipps dashboard, in a browser; no phone number was used and no phone rang",
    measured_at: new Date().toISOString(),
    voice_agent: "Nod Duty Call",
    opened_by: "this script, through the server's own function route; not by a guest in WhatsApp",
    manager_voice: `a recorded text-to-speech line (${test.clip.file}), not a person`,
    call: { ...call, seconds: Math.round((Date.parse(call.to) - Date.parse(call.from)) / 1000) },
    try: n,
    ...result,
    transcript,
    transcript_source: "copied from the Kipps dashboard; step times are from the server's event log and function_calls",
    note: "The hotel, the guest and the stay are fictional.",
  };
  console.log(JSON.stringify(out, null, 2));
  if (!a.write) return;
  const file = `evidence/voice/${call.from.slice(0, 10).replace(/-/g, "")}-web-test${result.passed ? "" : `-failed-${n}`}.json`;
  if (existsSync(at(file))) fail(`${file} exists; it is not overwritten.`);
  mkdirSync(at("evidence/voice"), { recursive: true });
  writeFileSync(at(file), JSON.stringify(out, null, 2) + "\n");
}
