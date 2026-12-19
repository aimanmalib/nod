// npm run kipps:flow — puts kipps/flows/nod-manager-no-answer.json into the Kipps workflow builder and records what Kipps says.
// Steps: find the campaign by name (or create it with the name only), PATCH the campaign settings (Kipps answers HTTP 500,
// not 400, to a campaign_goal over 50 characters — measured 17 Dec 2026; the flow file keeps that limit and it is checked here), fill the graph's {slots} with the org's ids, POST it to
// workflow/check, save it when Kipps says it can be saved, read it back. Nothing here starts the campaign or posts to its
// webhook, so no message is sent and no credit is spent. Writes evidence/flow/<name>.json without ids, secrets or numbers.
// Environment: KIPPS_API_KEY (state/kipps.env). `--dry` checks without saving.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { describeCheck, describeWorkflow, fillWorkflow, flowPath, sameJson } from "../src/kipps/flow.ts";

const at = (p) => new URL(`../${p}`, import.meta.url);
const flow = JSON.parse(readFileSync(at("kipps/flows/nod-manager-no-answer.json"), "utf8"));
const cfg = JSON.parse(readFileSync(at("config/nod.json"), "utf8")).kipps;
const key = process.env.KIPPS_API_KEY;
if (!key) {
  console.error("KIPPS_API_KEY is not set; nothing done.");
  process.exit(1);
}
const base = cfg.base_url.replace(/\/$/, "");
const headers = { ...Object.fromEntries(Object.entries(cfg.auth[0].headers).map(([k, v]) => [k, v.replace("{key}", key)])), "Content-Type": "application/json" };
async function kipps(method, path, body) {
  const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(cfg.timeout_ms * 4) });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  if (!res.ok) throw new Error(`${method} ${path.replace(/[0-9a-f-]{36}/g, "<uuid>")}: HTTP ${res.status}`);
  return json;
}
const list = (j) => (Array.isArray(j) ? j : j?.results ?? []);

if (String(flow.campaign.campaign_goal ?? "").length > flow.campaign_goal_max) {
  console.error(`campaign_goal is over ${flow.campaign_goal_max} characters; Kipps would answer HTTP 500. Nothing done.`);
  process.exit(1);
}
const existing = list(await kipps("GET", flow.paths.campaigns)).find((c) => c.name === flow.name);
const created = !existing;
const uuid = existing?.uuid ?? (await kipps("POST", flow.paths.campaigns, { name: flow.name })).uuid;
await kipps("PATCH", flowPath(flow, "campaign", uuid), flow.campaign);
const campaign = await kipps("GET", flowPath(flow, "campaign", uuid));

const agents = list(await kipps("GET", cfg.paths.agents));
const agent = agents.find((a) => a.name === "Nod Desk") ?? agents[0];
const ids = { campaign: uuid, secret: campaign.webhook_secret ?? "", agent: agent?.uuid ?? "", number: agent?.whatsapp_numbers?.[0]?.uuid ?? "", voicebot: cfg.voice.voicebot_id };
const workflow = fillWorkflow(flow.workflow, ids);

const check = await kipps("POST", flowPath(flow, "check", uuid), { workflow_data: workflow });
let saved = null;
if (check.can_save && !process.argv.includes("--dry")) {
  await kipps("PATCH", flowPath(flow, "campaign", uuid), { workflow_data: workflow });
  saved = (await kipps("GET", flowPath(flow, "campaign", uuid))).workflow_data;
}

const out = {
  read_at: new Date().toISOString(),
  source: "Kipps workflow builder API with the org's own API key: campaigns, workflow/check, campaign PATCH and GET",
  flow_file: "kipps/flows/nod-manager-no-answer.json",
  campaign: { name: campaign.name, created_now: created, status: campaign.campaign_status, audience_source: campaign.audience_source, timezone: campaign.timezone },
  check: describeCheck(check),
  saved: saved ? { matches_flow_file: sameJson(saved, workflow), ...describeWorkflow(saved) } : null,
  ladder_link: { route: "flow_webhook", campaign_id_in_config: cfg.voice.campaign_id === uuid, route_chosen: cfg.voice.route },
  credits_spent: 0,
  run: { measured: false, why: "This script never starts the campaign or posts to its webhook; the one webhook call is recorded in evidence/voice/20261219-x6.json. A run needs can_start: a phone number in the call step." },
};
mkdirSync(at("evidence/flow"), { recursive: true });
writeFileSync(at(`evidence/flow/${flow.name}.json`), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify({ created, can_save: check.can_save, can_start: check.can_start, issues: check.issues.length, saved: Boolean(saved), campaign_id_in_config: out.ladder_link.campaign_id_in_config }));
if (!out.ladder_link.campaign_id_in_config) console.log("config/nod.json kipps.voice.campaign_id is not this campaign's id: set it so the ladder's flow_webhook route reaches the flow.");
