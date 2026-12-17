// npm run kipps:status [-- --write] — is the Kipps dashboard in step with kipps/ (kipps/APPLY.md steps 5–7)?
// Two read-only GETs that spend no credits: the WhatsApp template list and the agent list. Compared with kipps/templates/*.json,
// the ungated functions of kipps/functions.json and config/nod.json kipps.built_in (src/kipps/apply-status.ts).
// Run with the key in the environment:  set -a; . state/kipps.env; set +a; npm run kipps:status -- --write
// --write saves evidence/templates.json. The answers carry the WhatsApp number, ids, function URLs with the path
// secret and access tokens: only counts, names, languages, categories and review states are kept; nothing else is printed.
// Each template row carries the language code and category Meta holds (live_language, live_category).
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { applyStatus } from "../src/kipps/apply-status.ts";

const at = (p) => new URL(`../${p}`, import.meta.url);
const json = (p) => JSON.parse(readFileSync(at(p), "utf8"));
const cfg = json("config/nod.json").kipps;
const key = process.env.KIPPS_API_KEY;
if (!key) {
  console.error("KIPPS_API_KEY is not set; nothing read.");
  process.exit(2);
}
const base = (process.env.KIPPS_BASE_URL || cfg.base_url).replace(/\/$/, "");
const style = cfg.auth[0];
const headers = Object.fromEntries(Object.entries(style.headers).map(([k, v]) => [k, v.replace("{key}", key).replace("{org}", process.env.KIPPS_ORG_ID ?? "")]));

async function get(path) {
  const res = await fetch(base + path, { headers, signal: AbortSignal.timeout(cfg.timeout_ms * 4) });
  let body = null;
  try {
    body = await res.json();
  } catch {}
  const list = Array.isArray(body) ? body : Array.isArray(body?.results) ? body.results : Array.isArray(body?.data) ? body.data : [];
  return { read: { method: "GET", path, status: res.status, count: list.length }, list };
}

// Draft templates (`submittable: false`, languages the Kipps form does not offer) are kept in kipps/ but never submitted.
const expected = {
  templates: readdirSync(at("kipps/templates/"))
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => json(`kipps/templates/${f}`))
    .filter((t) => t.submittable !== false)
    .map((t) => ({ name: t.name, language: t.language, category: t.category })),
  functions: json("kipps/functions.json").functions.filter((f) => f.gate === null).map((f) => f.name),
  builtIn: cfg.built_in,
};

const templates = await get(cfg.paths.templates);
const agents = await get(cfg.paths.agents);
const agent = agents.list.find((a) => a?.name === "Nod Desk") ?? null;
const functionNames = (agent?.cached_function_schema ?? []).map((f) => f?.name).filter((n) => typeof n === "string");
const numbers = Array.isArray(agent?.whatsapp_numbers) ? agent.whatsapp_numbers : [];

const result = {
  question: "Does the Kipps dashboard hold the templates, functions and built-ins that kipps/ defines (kipps/APPLY.md steps 5-7)?",
  measured_at: new Date().toISOString(),
  credits_spent: 0,
  reads: [templates.read, agents.read],
  agent: agent ? "Nod Desk" : null,
  number_on_agent: numbers.length > 0,
  number_status: numbers.map((n) => String(n?.status ?? "unknown")),
  ...applyStatus(expected, { templates: templates.list, functionNames }),
  note: "Only names, languages, categories and review states are recorded. The answers also carry the number, ids, function URLs with the path secret and access tokens; none of it is kept.",
};
console.log(JSON.stringify(result, null, 2));
if (process.argv.includes("--write")) writeFileSync(at("evidence/templates.json"), JSON.stringify(result, null, 2) + "\n");
