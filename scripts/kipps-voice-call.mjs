// npm run kipps:voice — measures the voice route once (W8, KJ19). Without --call it only reads the org's voice agents
// (GET /speech/voicebot/, no credit) and prints whether config/nod.json kipps.voice.voicebot_id names "Nod Duty Call".
// With --call it places ONE outbound call to the primary manager in state/managers.json on the configured route
// (kipps.voice.route); when that answers 4xx it tries the flow_webhook route once. A call is refused when today's
// evidence file already records one, so a rerun never rings twice. The script read to the manager is the config template
// filled with a fictional test request. Writes evidence/voice/<YYYYMMDD>.json: route, HTTP status, the answer's field
// names and status-like values, never the number, the key or ids. The spend is read in the dashboard (the wallet path
// answers 404 to the API key, docs/LIMITS.md), so `credits` stays null here.
// `--routes a,b` (X6) posts once on each named route in that order instead of the configured route + fallback, and
// `--tag x` writes evidence/voice/<YYYYMMDD>-x.json with the test request id "<x>test".
// Environment: KIPPS_API_KEY (state/kipps.env).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const at = (p) => new URL(`../${p}`, import.meta.url);
const read = (p) => JSON.parse(readFileSync(at(p), "utf8"));
const nod = read("config/nod.json");
const cfg = nod.kipps;
const v = cfg.voice;
const key = process.env.KIPPS_API_KEY;
if (!key) {
  console.error("KIPPS_API_KEY is not set; nothing done.");
  process.exit(1);
}
const base = cfg.base_url.replace(/\/$/, "");
const headers = { ...Object.fromEntries(Object.entries(cfg.auth[0].headers).map(([k, x]) => [k, x.replace("{key}", key)])), "Content-Type": "application/json" };

async function kipps(method, path, body) {
  const started = Date.now();
  const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(cfg.timeout_ms * 6) });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, ms: Date.now() - started, json, text };
}

const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
const fillJson = (x, vars) =>
  typeof x === "string" ? fill(x, vars) : Array.isArray(x) ? x.map((y) => fillJson(y, vars)) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, fillJson(y, vars)])) : x;

/** The answer without numbers or ids: field names, and short status-like string values. */
export function describeAnswer(r) {
  const j = r.json;
  const safe = (s) => String(s).replace(/\+?\d[\d\s-]{6,}\d/g, "<number>").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "<uuid>").slice(0, 160);
  if (!j || typeof j !== "object") return { http: r.status, ms: r.ms, body_text: safe(r.text.slice(0, 200)) };
  const fields = Object.keys(j);
  const values = Object.fromEntries(Object.entries(j).filter(([k, x]) => typeof x === "string" && /status|detail|error|message|state|duration/i.test(k)).map(([k, x]) => [k, safe(x)]));
  const durations = Object.fromEntries(Object.entries(j).filter(([k, x]) => typeof x === "number" && /duration|seconds|credit|cost/i.test(k)));
  return { http: r.status, ms: r.ms, fields, values, ...durations };
}

const bots = await kipps("GET", "/speech/voicebot/");
const list = Array.isArray(bots.json) ? bots.json : bots.json?.results ?? [];
const bot = list.find((b) => b.name === "Nod Duty Call");
console.log(JSON.stringify({ voice_agents: list.length, nod_duty_call: Boolean(bot), voicebot_id_in_config: Boolean(bot) && v.voicebot_id === bot.id, route: v.route }));
if (!process.argv.includes("--call")) process.exit(0);
if (!bot || v.voicebot_id !== bot.id) {
  console.error("config/nod.json kipps.voice.voicebot_id is not the Nod Duty Call agent; no call placed.");
  process.exit(1);
}

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const tag = arg("tag");
const named = arg("routes")?.split(",").filter(Boolean);
if (named?.some((r) => !v.routes[r])) {
  console.error(`Unknown route in --routes; known: ${Object.keys(v.routes).join(", ")}.`);
  process.exit(1);
}
if (!named && !v.routes[v.route]) {
  console.error(`kipps.voice.route is "${v.route}", which places no call; name a phone route with --routes=${Object.keys(v.routes).join("|")}.`);
  process.exit(1);
}
const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
const file = `evidence/voice/${day}${tag ? `-${tag}` : ""}.json`;
if (existsSync(at(file)) && read(file).attempts?.length) {
  console.error(`${file} already records a call today; no second call.`);
  process.exit(1);
}
// The credit guard (config/budget.json): voice_call is a stoppable use, refused at or below judge_reserve + margin. The
// balance is the last numeric reading in evidence/credits.json (the dashboard; the wallet path answers 404 to the key).
const budget = read("config/budget.json");
const floor = budget.judge_reserve + budget.guard.margin_above_reserve;
const last = read("evidence/credits.json").readings.filter((r) => typeof r.balance === "number").at(-1);
if (budget.guard.stops.includes(v.credit_use) && (!last || last.balance <= floor)) {
  console.error(`No balance reading above ${floor} credits in evidence/credits.json; no call placed.`);
  process.exit(1);
}
const managers = read("state/managers.json");
const m = (Array.isArray(managers) ? managers : managers.managers ?? []).find((x) => x.role === "primary");
if (!m?.phone) {
  console.error("No primary manager with a phone in state/managers.json; no call placed.");
  process.exit(1);
}

const test = { id: `${tag ?? "w8"}test`, need: "room change (test call)", guest: "Test guest", room: "104", ask: "a quieter room", tried: "earplugs offered", policy: "a free change needs a manager", suggested: "move to room 208 tonight" };
const script = fill(v.script, { ...test, manager: m.name });
const vars = { voicebot: v.voicebot_id, campaign: v.campaign_id, to: m.phone, manager: m.name, room: v.room.replace("{id}", test.id), ref: test.id, script };

const attempts = [];
async function attempt(route) {
  const r = v.routes[route];
  const res = await kipps("POST", fill(r.path, vars), fillJson(r.body, vars));
  attempts.push({ route, at: new Date().toISOString(), path_in_schema: route === "flow_webhook", ...describeAnswer(res) });
  return res.status;
}
if (named) for (const route of named) await attempt(route);
else {
  const first = await attempt(v.route);
  if (first >= 400 && first < 500 && v.route !== "flow_webhook") await attempt("flow_webhook");
}

const out = {
  measured_at: new Date().toISOString(),
  source: `npm run kipps:voice -- --call${named ? ` --routes=${named.join(",")}` : ""}${tag ? ` --tag=${tag}` : ""}: one POST per route with the org's own API key; numbers, ids and the key are not recorded`,
  voice_agent: "Nod Duty Call (Kipps Voice Agent, Free plan, no phone number bought)",
  to: "primary duty manager in the server's manager list (number not recorded)",
  test_request: test.id,
  script_words: script.split(/\s+/).length,
  attempts,
  // A 2xx from the workflow webhook means Kipps took the contact into the flow, not that a phone rang: the flow's own
  // check decides whether it can run (evidence/flow/nod-manager-no-answer.json), so only a speech route's 2xx counts as placed.
  accepted: attempts.some((a) => a.http >= 200 && a.http < 300),
  placed: attempts.some((a) => a.http >= 200 && a.http < 300 && a.route !== "flow_webhook"),
  balance_before: { credits: last.balance, at: last.at, source: last.source },
  credits: null,
  credits_note: "The wallet path answers 404 to the API key; the spend is read in the dashboard (Call Logs, wallet).",
};
if (attempts.some((a) => a.route === "flow_webhook" && a.http >= 200 && a.http < 300)) {
  const c = await kipps("GET", `/campaign/campaigns/${v.campaign_id}/`);
  out.flow_after = { read_at: new Date().toISOString(), http: c.status, campaign_status: c.json?.campaign_status ?? null, leads_count: c.json?.leads_count ?? null };
}
mkdirSync(at("evidence/voice"), { recursive: true });
writeFileSync(at(file), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify({ file, accepted: out.accepted, placed: out.placed, attempts: attempts.map((a) => `${a.route}:${a.http}`) }));
