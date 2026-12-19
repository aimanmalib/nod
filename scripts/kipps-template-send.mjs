// npm run kipps:template-send -- <template> — sends ONE approved template (W5, KJ22) to the primary duty manager in
// state/managers.json, with the body the server sends: a follow-up template (src/followup/ask.ts: { to, template_name,
// parameters: { body: [id] } }) or the manager card config/nod.json card.template (src/kipps/cards.ts: the short card's slots,
// filled from card.sample, whose link opens the sample decision page). It proves the send path once a template is approved,
// without waiting for a real guest. Refused when: the template is not APPROVED in the last reading (evidence/templates.json,
// `npm run kipps:status`), it is not one of those templates, today's evidence file already records a send of it, or the
// credit guard (config/budget.json) has no balance reading above the floor.
// Writes evidence/templates/send-<YYYYMMDD>.json: template, HTTP status, field names and status-like values of the answer;
// never the number, the key or ids. Environment: KIPPS_API_KEY (state/kipps.env).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (p) => new URL(`../${p}`, import.meta.url);
const read = (p) => JSON.parse(readFileSync(at(p), "utf8"));

/** The follow-up templates the server sends with one body parameter (the request id): CSAT and the fix check. */
export function followupTemplates(nod) {
  const names = [];
  for (const q of [nod.csat, nod.fix_check]) for (const l of q.template_langs) names.push(q.template.replace("{lang}", l));
  return names;
}

/** Every template this script may send: the follow-up templates and the manager card the server sends (card.template). */
export const sendableTemplates = (nod) => [...followupTemplates(nod), nod.card.template];

/** Why the send must not happen, or null. `reading` = evidence/templates.json; `sentToday` = today's file already sends `name`. */
export function refusal({ nod, reading, budget, credits, name, sentToday }) {
  if (!sendableTemplates(nod).includes(name)) return `${name} is not a template this script sends (${sendableTemplates(nod).join(", ")})`;
  const t = reading.templates?.find((x) => x.name === name);
  if (t?.status !== "APPROVED") return `${name} is ${t?.status ?? "not in the reading"} in evidence/templates.json, not APPROVED`;
  if (sentToday) return `today's evidence file already records a send of ${name}; no second send`;
  const floor = budget.judge_reserve + budget.guard.margin_above_reserve;
  const last = credits.readings.filter((r) => typeof r.balance === "number").at(-1);
  if (budget.guard.stops.includes(USE) && (!last || last.balance <= floor)) return `no balance reading above ${floor} credits`;
  return null;
}

/** The eight card slots in card.sample's order (src/escalation/card.ts SLOTS). */
const SLOTS = ["need", "guest", "room", "ask", "tried", "policy", "suggested", "link"];

/** The short card's body parameters, from card.sample: the slots card.short.slots names, in that order. */
export const cardParams = (card) => card.short.slots.map((k) => card.sample[SLOTS.indexOf(k)]);

/**
 * The server's body for `name`: the manager card gets its sample slots (the link opens the sample decision page); a
 * follow-up template gets a fictional request id as {{1}}, like src/followup/ask.ts.
 */
export const sendBody = (to, name, ref, nod) =>
  nod && name === nod.card.template && name === nod.card.short.template
    ? { to, template_name: name, parameters: { body: cardParams(nod.card) } }
    : { to, template_name: name, parameters: { body: [ref] } };

/** The answer without numbers or ids: field names and short status-like string values. */
export function describeAnswer(status, ms, text) {
  const safe = (s) => String(s).replace(/\+?\d[\d\s-]{6,}\d/g, "<number>").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "<uuid>").replace(/wamid\.[\w=-]+/g, "<wamid>").slice(0, 160);
  let j = null;
  try {
    j = JSON.parse(text);
  } catch {}
  if (!j || typeof j !== "object" || Array.isArray(j)) return { http: status, ms, body_text: safe(text.slice(0, 200)) };
  const values = Object.fromEntries(Object.entries(j).filter(([k, x]) => typeof x === "string" && /status|detail|error|message|success/i.test(k)).map(([k, x]) => [k, safe(x)]));
  const flags = Object.fromEntries(Object.entries(j).filter(([, x]) => typeof x === "boolean"));
  return { http: status, ms, fields: Object.keys(j), values, ...flags };
}

const USE = "development";
const REF = "w5test";

async function main() {
  const name = process.argv[2] ?? "nod_csat_en";
  const key = process.env.KIPPS_API_KEY;
  if (!key) throw new Error("KIPPS_API_KEY is not set; nothing done.");
  const nod = read("config/nod.json");
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const file = `evidence/templates/send-${day}.json`;
  const earlier = existsSync(at(file)) ? read(file) : null;
  const sentToday = (earlier?.sends ?? []).some((x) => x.template === name);
  const why = refusal({ nod, reading: read("evidence/templates.json"), budget: read("config/budget.json"), credits: read("evidence/credits.json"), name, sentToday });
  if (why) throw new Error(`${why}; nothing sent.`);
  const managers = read("state/managers.json");
  const m = (Array.isArray(managers) ? managers : managers.managers ?? []).find((x) => x.role === "primary");
  if (!m?.phone) throw new Error("No primary manager with a phone in state/managers.json; nothing sent.");

  const cfg = nod.kipps;
  const headers = { ...Object.fromEntries(Object.entries(cfg.auth[0].headers).map(([k, x]) => [k, x.replace("{key}", key)])), "Content-Type": "application/json" };
  const started = Date.now();
  const res = await fetch(cfg.base_url.replace(/\/$/, "") + cfg.paths.send_template, {
    method: "POST",
    headers,
    body: JSON.stringify(sendBody(m.phone, name, REF, nod)),
    signal: AbortSignal.timeout(cfg.timeout_ms * 4),
  });
  const answer = describeAnswer(res.status, Date.now() - started, await res.text());
  const last = read("evidence/credits.json").readings.filter((r) => typeof r.balance === "number").at(-1);
  const send = { template: name, test_request: name === nod.card.template ? "card.sample" : REF, at: new Date().toISOString(), ...answer };
  const out = {
    ...earlier,
    measured_at: new Date().toISOString(),
    source: "npm run kipps:template-send: one POST send-template with the org's own API key and the server's body shape; numbers, ids and the key are not recorded",
    to: "primary duty manager in the server's manager list (number not recorded)",
    credit_use: USE,
    sends: [...(earlier?.sends ?? []), send],
    accepted: [...(earlier?.sends ?? []), send].every((x) => x.http >= 200 && x.http < 300),
    delivered: null,
    delivered_note: "Kipps answering 2xx means it accepted the send; delivery to the phone is read on the handset or in the dashboard and recorded separately.",
    balance_before: earlier?.balance_before ?? { credits: last.balance, at: last.at, source: last.source },
  };
  mkdirSync(at("evidence/templates"), { recursive: true });
  writeFileSync(at(file), JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify({ file, accepted: out.accepted, http: answer.http, values: answer.values ?? answer.body_text }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
}
