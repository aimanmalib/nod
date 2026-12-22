// npm run live:read -- --since <ISO start of the run> --db <copy of nod.db> [--credits-before N --credits-after N] [--write]
// npm run live:read -- --since <ISO> --db <copy> --sends evidence/live/<YYYYMMDD>-sends.json [--tag rerun] [--write]
// npm run live:read -- --voice-note --voice-source person|tts --since <ISO just before the note> --db <copy> [--write]
// Reads the live run of docs/LIVE-RUN.md back: the guest's WhatsApp conversation from Kipps (GET only, no credits) and the API
// function calls Nod recorded (function_calls table of a copy of the server's database), scored by src/live/score.ts.
// Environment: KIPPS_API_KEY, NOD_LIVE_GUEST (the guest's WhatsApp number, never written anywhere) and NOD_LINK_SECRET (the salt
// of the recorded hash). --write saves evidence/live/<YYYYMMDD>.json: ids, languages, function names, times and counts only.
// --voice-note scores the one voice note of config/live-run.json voice_note instead (src/live/voice-note.ts) and saves
// evidence/live/voice-note-<YYYYMMDD>.json; --voice-source says who spoke it (a person, or text-to-speech).
// --sends takes the guest side's send log (ids + UTC times, src/live/sends.ts, D50): Kipps returns only the last 10 messages of a
// conversation, so the windows come from the log and Kipps is read only for reply times. With --sends and no KIPPS_API_KEY or
// NOD_LIVE_GUEST, Kipps is not read at all and first reply times stay empty. A later read of the same run (same --since) keeps the
// reply times an earlier one found (keepReplies, src/live/score.ts); `server_ms` is how fast Nod answered (src/live/timing.ts, D55).
// escalations.monitor counts the requests the server-side monitor opened in the run (watch_seen), by why; reached_manager = agent +
// monitor; the agent's score is unchanged (withMonitor, src/live/score.ts, D62).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { messageFields, pickConversation } from "../src/live/conversation.ts";
import { checkPlan, keepReplies, scoreRun, withMonitor } from "../src/live/score.ts";
import { summariseTiming } from "../src/live/timing.ts";
import { linesFromSends, parseSends } from "../src/live/sends.ts";
import { monitorRows } from "../src/live/monitor.ts";
import { scoreVoiceNote } from "../src/live/voice-note.ts";

const at = (p) => new URL(`../${p}`, import.meta.url);
const json = (p) => JSON.parse(readFileSync(at(p), "utf8"));
const { values: a } = parseArgs({
  options: {
    since: { type: "string" },
    until: { type: "string" },
    db: { type: "string" },
    "credits-before": { type: "string" },
    "credits-after": { type: "string" },
    write: { type: "boolean", default: false },
    "voice-note": { type: "boolean", default: false },
    "voice-source": { type: "string" },
    sends: { type: "string" },
    tag: { type: "string" },
  },
});
const fail = (msg) => {
  console.error(msg);
  process.exit(2);
};

// --tag <name> keeps a partial re-run (X3b: four messages re-asked after a fix) apart from the full run of the same day.
if (a.tag !== undefined && !/^[a-z0-9-]{1,20}$/.test(a.tag)) fail("--tag takes 1-20 of a-z, 0-9 and -");
const plan = json("config/live-run.json");
const problems = checkPlan(plan);
if (problems.length) fail(`config/live-run.json: ${problems.join("; ")}`);
const since = a.since && new Date(a.since);
if (!since || Number.isNaN(since.getTime())) fail("--since <ISO time the first message was sent> is required");
const voiceSources = ["person", "tts"];
if (a["voice-note"] && !voiceSources.includes(a["voice-source"] ?? "")) fail(`--voice-source ${voiceSources.join("|")} is required with --voice-note`);
if (!a.db) fail("--db <copy of the server's nod.db> is required (docs/LIVE-RUN.md step 5)");
if (a.sends && a["voice-note"]) fail("--sends scores the 20 messages; read the voice note without it");
let sends = null;
if (a.sends) {
  try {
    sends = parseSends(JSON.parse(readFileSync(a.sends, "utf8")), plan);
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
}
const { KIPPS_API_KEY: key, NOD_LIVE_GUEST: guest, NOD_LINK_SECRET: salt } = process.env;
const readKipps = Boolean(key && guest);
if (!sends && (!key || !guest || !salt)) fail("KIPPS_API_KEY, NOD_LIVE_GUEST and NOD_LINK_SECRET must be set; nothing read.");
if (readKipps && !salt) fail("NOD_LINK_SECRET must be set to hash the guest number; nothing read.");

const cfg = json("config/nod.json").kipps;
const base = (process.env.KIPPS_BASE_URL || cfg.base_url).replace(/\/$/, "");
const headers = Object.fromEntries(Object.entries(cfg.auth[0].headers).map(([k, v]) => [k, v.replace("{key}", key).replace("{org}", process.env.KIPPS_ORG_ID ?? "")]));
const path = "/integrations/whatsapp-conversation-by-number/";
const pages = [];
const reads = [];
let url = readKipps ? `${base}${path}?phone_number=${encodeURIComponent(guest.replace(/\D/g, ""))}` : null;
while (url && pages.length < plan.max_pages) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(cfg.timeout_ms * 4) });
  reads.push({ method: "GET", path, status: res.status });
  if (!res.ok) break;
  const body = await res.json();
  pages.push(body);
  url = typeof body?.next === "string" && body.next.startsWith(base) ? body.next : null;
}

const conv = readKipps ? pickConversation(pages, guest) : { found: false, lines: [], truncated: false };
const kippsLines = conv.lines.filter((l) => l.at >= since.toISOString() && (!a.until || l.at <= new Date(a.until).toISOString()));
const lines = sends ? linesFromSends(plan, sends, kippsLines) : kippsLines;
const db = new DatabaseSync(a.db, { readOnly: true });
const hasMs = db.prepare("PRAGMA table_info(function_calls)").all().some((c) => c.name === "ms");
const calls = db
  .prepare(`SELECT at, fn, status, result, booking_code${hasMs ? ", ms" : ""} FROM function_calls WHERE at >= ? ORDER BY id`)
  .all(since.toISOString());
const watched = monitorRows(db, since.toISOString(), a.until ? new Date(a.until).toISOString() : undefined);
db.close();

const num = (v) => (v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : fail(`not a number: ${v}`));
const before = num(a["credits-before"]);
const after = num(a["credits-after"]);
const guestHash = !readKipps ? null : createHash("sha256").update(`${salt}:${guest.replace(/\D/g, "")}`).digest("hex");
const day = since.toISOString().slice(0, 10).replace(/-/g, "");
if (a["voice-note"]) {
  const note = {
    question: "Did the Kipps agent understand one Hindi voice note on WhatsApp: what did Kipps store for it, and which Nod function did it call?",
    measured_at: new Date().toISOString(),
    since: since.toISOString(),
    guest: guestHash,
    voice_source: a["voice-source"],
    reads,
    conversation_found: conv.found,
    ...scoreVoiceNote(plan.voice_note, lines, calls, (at) => messageFields(pages, guest, at), plan.window_slack_s, a.until && new Date(a.until).toISOString()),
    note: "The spoken line is config/live-run.json voice_note; no text, number or id from Kipps is kept, only the field names of the stored message.",
  };
  console.log(JSON.stringify(note, null, 2));
  if (a.write) {
    mkdirSync(at("evidence/live/"), { recursive: true });
    writeFileSync(at(`evidence/live/voice-note-${day}.json`), JSON.stringify(note, null, 2) + "\n");
  }
  process.exit(0);
}
// The monitor's requests are counted beside the agent's, never in functions_correct (withMonitor in src/live/score.ts, D62).
const score = withMonitor(scoreRun(plan, lines, calls, a.until ? new Date(a.until).toISOString() : undefined), watched);
const fresh = {
  question: "In a live WhatsApp run of the 20 planned guest messages, how often did the Kipps agent call the expected Nod function?",
  measured_at: new Date().toISOString(),
  since: since.toISOString(),
  guest: guestHash,
  reads,
  source: sends ? "send log + function_calls" : "Kipps conversation + function_calls",
  send_log: sends ? { file: a.sends.split("/").pop(), rows: sends.length } : null,
  conversation_found: conv.found,
  conversation_truncated: conv.truncated,
  function_calls_read: calls.length,
  credits: { before, after, spent: before !== null && after !== null ? Math.round((before - after) * 100) / 100 : null, cap: json("config/budget.json").allocations.live_suite },
  server_ms: summariseTiming(calls, plan.function_ms_limit),
  ...score,
  note: "Message texts are config/live-run.json; no text, number or id from Kipps is kept. The guest number is a salted sha256.",
};
// A read after every 4 sends (docs/LIVE-RUN.md) keeps the reply times an earlier read of the same run saw (keepReplies, src/live/score.ts).
const out = at(`evidence/live/${day}${a.tag ? `-${a.tag}` : ""}.json`);
const result = keepReplies(existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null, fresh);
console.log(JSON.stringify({ ...result, messages: `${result.messages.length} rows` }, null, 2));
if (a.write) {
  mkdirSync(at("evidence/live/"), { recursive: true });
  writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
}
