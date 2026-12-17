// npm run live:read -- --since <ISO start of the run> --db <copy of nod.db> [--credits-before N --credits-after N] [--write]
// Reads the live run of docs/LIVE-RUN.md back: the guest's WhatsApp conversation from Kipps (GET only, no credits) and the API
// function calls Nod recorded (function_calls table of a copy of the server's database), scored by src/live/score.ts.
// Environment: KIPPS_API_KEY, NOD_LIVE_GUEST (the guest's WhatsApp number, never written anywhere) and NOD_LINK_SECRET (the salt
// of the recorded hash). --write saves evidence/live/<YYYYMMDD>.json: ids, languages, function names, times and counts only.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { pickConversation } from "../src/live/conversation.ts";
import { checkPlan, scoreRun } from "../src/live/score.ts";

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
  },
});
const fail = (msg) => {
  console.error(msg);
  process.exit(2);
};

const plan = json("config/live-run.json");
const problems = checkPlan(plan);
if (problems.length) fail(`config/live-run.json: ${problems.join("; ")}`);
const since = a.since && new Date(a.since);
if (!since || Number.isNaN(since.getTime())) fail("--since <ISO time the first message was sent> is required");
if (!a.db) fail("--db <copy of the server's nod.db> is required (docs/LIVE-RUN.md step 5)");
const { KIPPS_API_KEY: key, NOD_LIVE_GUEST: guest, NOD_LINK_SECRET: salt } = process.env;
if (!key || !guest || !salt) fail("KIPPS_API_KEY, NOD_LIVE_GUEST and NOD_LINK_SECRET must be set; nothing read.");

const cfg = json("config/nod.json").kipps;
const base = (process.env.KIPPS_BASE_URL || cfg.base_url).replace(/\/$/, "");
const headers = Object.fromEntries(Object.entries(cfg.auth[0].headers).map(([k, v]) => [k, v.replace("{key}", key).replace("{org}", process.env.KIPPS_ORG_ID ?? "")]));
const path = "/integrations/whatsapp-conversation-by-number/";
const pages = [];
const reads = [];
let url = `${base}${path}?phone_number=${encodeURIComponent(guest.replace(/\D/g, ""))}`;
while (url && pages.length < plan.max_pages) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(cfg.timeout_ms * 4) });
  reads.push({ method: "GET", path, status: res.status });
  if (!res.ok) break;
  const body = await res.json();
  pages.push(body);
  url = typeof body?.next === "string" && body.next.startsWith(base) ? body.next : null;
}

const conv = pickConversation(pages, guest);
const lines = conv.lines.filter((l) => l.at >= since.toISOString() && (!a.until || l.at <= new Date(a.until).toISOString()));
const db = new DatabaseSync(a.db, { readOnly: true });
const calls = db.prepare("SELECT at, fn, status, result, booking_code FROM function_calls WHERE at >= ? ORDER BY id").all(since.toISOString());
db.close();

const num = (v) => (v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : fail(`not a number: ${v}`));
const before = num(a["credits-before"]);
const after = num(a["credits-after"]);
const score = scoreRun(plan, lines, calls, a.until ? new Date(a.until).toISOString() : undefined);
const result = {
  question: "In a live WhatsApp run of the 20 planned guest messages, how often did the Kipps agent call the expected Nod function?",
  measured_at: new Date().toISOString(),
  since: since.toISOString(),
  guest: createHash("sha256").update(`${salt}:${guest.replace(/\D/g, "")}`).digest("hex"),
  reads,
  conversation_found: conv.found,
  conversation_truncated: conv.truncated,
  function_calls_read: calls.length,
  credits: { before, after, spent: before !== null && after !== null ? before - after : null, cap: json("config/budget.json").allocations.live_suite },
  ...score,
  note: "Message texts are config/live-run.json; no text, number or id from Kipps is kept. The guest number is a salted sha256.",
};
console.log(JSON.stringify({ ...result, messages: `${result.messages.length} rows` }, null, 2));
if (a.write) {
  mkdirSync(at("evidence/live/"), { recursive: true });
  const day = result.since.slice(0, 10).replace(/-/g, "");
  writeFileSync(at(`evidence/live/${day}.json`), JSON.stringify(result, null, 2) + "\n");
}
