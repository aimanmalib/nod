// Read-only Kipps probe for spike S5 (Contacts API): do the contact list and the custom field list answer our key?
// Two GET requests from config/nod.json kipps.contacts.paths; reading a list spends no credits.
// Run with the key in the environment:  set -a; . state/kipps.env; set +a; node scripts/kipps-contacts-probe.mjs [--write]
// --write saves the result under "recheck" in evidence/spikes/S5.json. Only status, response keys and counts are kept:
// no key, no org id, no contact values (a contact list can hold phone numbers).
import { readFileSync, writeFileSync } from "node:fs";

const cfg = JSON.parse(readFileSync(new URL("../config/nod.json", import.meta.url), "utf8")).kipps;
const key = process.env.KIPPS_API_KEY;
if (!key) {
  console.error("KIPPS_API_KEY is not set; nothing probed.");
  process.exit(2);
}
const s0 = JSON.parse(readFileSync(new URL("../evidence/spikes/S0.json", import.meta.url), "utf8"));
const style = cfg.auth.find((a) => a.name === s0.auth_style) ?? cfg.auth[0];
const base = (process.env.KIPPS_BASE_URL || cfg.base_url).replace(/\/$/, "");
const headers = Object.fromEntries(Object.entries(style.headers).map(([k, v]) => [k, v.replace("{key}", key)]));

async function get(path) {
  const res = await fetch(base + path, { headers, signal: AbortSignal.timeout(cfg.timeout_ms * 4) });
  const text = await res.text();
  let keys = null;
  let count = null;
  try {
    const j = JSON.parse(text);
    if (Array.isArray(j)) count = j.length;
    else {
      keys = Object.keys(j);
      if (typeof j.count === "number") count = j.count;
      else if (Array.isArray(j.results)) count = j.results.length;
    }
  } catch {}
  return { method: "GET", path, status: res.status, response_keys: keys, count };
}

const reads = [await get(cfg.contacts.paths.contacts), await get(cfg.contacts.paths.fields)];
const recheck = {
  measured_at: new Date().toISOString(),
  base_url: base,
  auth_style: style.name,
  credits_spent: 0,
  reads,
  passed: reads.every((r) => r.status === 200),
};
console.log(JSON.stringify(recheck, null, 2));
if (process.argv.includes("--write")) {
  const url = new URL("../evidence/spikes/S5.json", import.meta.url);
  const s5 = JSON.parse(readFileSync(url, "utf8"));
  s5.recheck = recheck;
  writeFileSync(url, JSON.stringify(s5, null, 2) + "\n");
}
