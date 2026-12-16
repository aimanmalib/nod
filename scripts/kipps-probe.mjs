// Read-only Kipps probe for spike S0 (PRD §6.3): is the key valid, with which auth style, and what do the read endpoints answer?
// Only GET requests, none of which spends credits (the credential test is documented as free; the others read lists).
// Run with the key in the environment:  set -a; . state/kipps.env; set +a; node scripts/kipps-probe.mjs [--write]
// --write saves evidence/spikes/S0.json. The key, the org id and any phone-shaped value never reach the output.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const cfg = JSON.parse(readFileSync(new URL("../config/nod.json", import.meta.url), "utf8")).kipps;
const key = process.env.KIPPS_API_KEY;
if (!key) {
  console.error("KIPPS_API_KEY is not set; nothing probed.");
  process.exit(2);
}
const base = (process.env.KIPPS_BASE_URL || cfg.base_url).replace(/\/$/, "");
const fill = (v) => v.replace("{key}", key).replace("{org}", process.env.KIPPS_ORG_ID ?? "");
const scrub = (t) => t.split(key).join("<key>").replace(/\+?\d[\d\s-]{8,}\d/g, "<digits>").slice(0, 200);

async function get(path, style) {
  const headers = Object.fromEntries(Object.entries(style.headers).map(([k, v]) => [k, fill(v)]));
  const t0 = performance.now();
  try {
    const res = await fetch(base + path, { headers, signal: AbortSignal.timeout(cfg.timeout_ms * 4) });
    const text = await res.text();
    let shape = "text";
    try {
      const j = JSON.parse(text);
      shape = Array.isArray(j) ? `array(${j.length})` : `object{${Object.keys(j).join(",")}}`;
    } catch {}
    return { path, auth: style.name, status: res.status, ms: Math.round(performance.now() - t0), shape, body: shape.startsWith("object") ? scrub(text) : undefined };
  } catch (e) {
    return { path, auth: style.name, status: 0, ms: Math.round(performance.now() - t0), error: String(e.name) };
  }
}

const auth = [];
for (const style of cfg.auth) auth.push(await get(cfg.paths.credential_test, style));
const working = cfg.auth.find((s, i) => auth[i].status === 200);
const reads = working ? await Promise.all([cfg.paths.agents, cfg.paths.templates, cfg.paths.wallet].map((p) => get(p, working))) : [];
const result = {
  spike: "S0",
  measured_at: new Date().toISOString(),
  base_url: base,
  question: "Is the API key valid, with which auth style, and which read endpoints answer?",
  passed: Boolean(working),
  auth_style: working?.name ?? null,
  credits_spent: 0,
  auth_ladder: auth,
  reads,
};
console.log(JSON.stringify(result, null, 2));
if (process.argv.includes("--write")) {
  mkdirSync(new URL("../evidence/spikes/", import.meta.url), { recursive: true });
  writeFileSync(new URL("../evidence/spikes/S0.json", import.meta.url), JSON.stringify(result, null, 2) + "\n");
}
