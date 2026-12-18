// npm run kipps:bugs — re-runs, once and in our own Kipps organisation, the functional bugs listed in docs/KIPPS-FEEDBACK.md
// that an API call can show, and writes evidence/spikes/S11-kipps-bugs.json. No message is sent and no credit is spent:
//   voice_routes   one public GET of the API schema (no key): are /speech/phone-call/ and /speech/outbound-sip-call/ listed?
//   tags_patch     the FICTIONAL test contact of J6 (never messaged): PATCH `tags` with one new tag, read back, then PATCH the
//                  old list back. Does a PATCH add to the tags or replace them?
//   campaign_goal  the saved nod-manager-no-answer campaign: PATCH a goal of max+1 characters, then put the flow file's goal
//                  back. Is the answer a 400 that names the field, or a 500?
// Kept: HTTP statuses, tag names, lengths. Not kept: the key, ids, the number, response bodies.
// Environment: KIPPS_API_KEY (state/kipps.env).
import { readFileSync, writeFileSync } from "node:fs";

const at = (p) => new URL(`../${p}`, import.meta.url);
const cfg = JSON.parse(readFileSync(at("config/nod.json"), "utf8")).kipps;
const flow = JSON.parse(readFileSync(at("kipps/flows/nod-manager-no-answer.json"), "utf8"));
const key = process.env.KIPPS_API_KEY;
if (!key) {
  console.error("KIPPS_API_KEY is not set; nothing done.");
  process.exit(1);
}
const base = cfg.base_url.replace(/\/$/, "");
const headers = { ...Object.fromEntries(Object.entries(cfg.auth[0].headers).map(([k, v]) => [k, v.replace("{key}", key)])), "Content-Type": "application/json" };
async function call(method, path, body, auth = true) {
  const res = await fetch(base + path, { method, headers: auth ? headers : {}, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(cfg.timeout_ms * 4) });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json };
}
const list = (j) => (Array.isArray(j) ? j : j?.results ?? []);
const names = (tags) => (tags ?? []).map((t) => (typeof t === "string" ? t : t?.name)).filter(Boolean).sort();
const digits = (s) => String(s ?? "").replace(/\D/g, "");

async function voiceRoutes() {
  const r = await call("GET", "/api/schema/?format=json", null, false);
  const paths = Object.keys(r.json?.paths ?? {});
  const shape = (p) => p.replace(/\{\w+\}/g, "{}");
  const listed = new Set(paths.map(shape));
  return {
    http: r.status,
    paths_total: paths.length,
    routes: Object.fromEntries(Object.entries(cfg.voice.routes).map(([n, v]) => [n, { path: v.path, in_schema: listed.has(shape(v.path)) }])),
  };
}

async function tagsPatch() {
  // Same fictional number as tests/live/contacts.live.test.ts, built in parts (D-N11).
  const phone = ["+91", "99999", "0", "4242"].join("");
  const found = await call("GET", `${cfg.contacts.paths.contacts}?${cfg.contacts.phone_query}=${encodeURIComponent(phone)}`);
  const contact = list(found.json).find((c) => digits(c[cfg.contacts.body.phone]) === digits(phone));
  if (!contact) return { measured: false, why: `fictional contact not found (HTTP ${found.status}); run npm run kipps:contacts-live first` };
  const path = `${cfg.contacts.paths.contacts}${contact.id}/`;
  const tag = cfg.contacts.body.tags;
  const before = names(contact[tag]);
  const probe = "nod:recheck";
  const patch = await call("PATCH", path, { [tag]: [probe] });
  const after = names((await call("GET", path)).json?.[tag]);
  const restore = await call("PATCH", path, { [tag]: before });
  const restored = names((await call("GET", path)).json?.[tag]);
  return {
    sent: { tags: [probe] },
    before,
    patch_http: patch.status,
    after,
    old_tags_kept: before.every((t) => after.includes(t)),
    restore_http: restore.status,
    restored_matches_before: JSON.stringify(restored) === JSON.stringify(before),
  };
}

async function campaignGoal() {
  const found = list((await call("GET", flow.paths.campaigns)).json).find((c) => c.name === flow.name);
  if (!found) return { measured: false, why: "campaign not found; run npm run kipps:flow first" };
  const path = flow.paths.campaign.replace("{campaign}", found.uuid);
  const max = flow.campaign_goal_max;
  const at_max = await call("PATCH", path, { campaign_goal: "g".repeat(max) });
  const over = await call("PATCH", path, { campaign_goal: "g".repeat(max + 1) });
  const restore = await call("PATCH", path, { campaign_goal: flow.campaign.campaign_goal });
  const now = (await call("GET", path)).json?.campaign_goal;
  return {
    at_max: { length: max, http: at_max.status },
    over_max: { length: max + 1, http: over.status, names_the_field: Boolean(over.json && JSON.stringify(over.json).includes("campaign_goal")) },
    restore_http: restore.status,
    restored_matches_flow_file: now === flow.campaign.campaign_goal,
  };
}

const out = {
  read_at: new Date().toISOString(),
  source: "Kipps API with the org's own key (one public schema GET without a key); each check run once, state put back",
  credits_spent: 0,
  voice_routes: await voiceRoutes(),
  tags_patch: await tagsPatch(),
  campaign_goal: await campaignGoal(),
};
writeFileSync(at("evidence/spikes/S11-kipps-bugs.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out));
