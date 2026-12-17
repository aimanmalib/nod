// npm run kipps:schema — which of the voice routes in config/nod.json kipps.voice.routes does the published Kipps API schema list?
// One public GET, no key, no credits: <base_url>/api/schema/?format=json (the "Kipps AI API Docs" link). Writes
// evidence/spikes/S10-voice-routes.json: the schema's version and path count, each route's path pattern and whether the
// schema lists it, and whether the contact `source` enum names WEB_CALL (the browser voice call). Nothing else is kept.
import { readFileSync, writeFileSync } from "node:fs";

const at = (p) => new URL(`../${p}`, import.meta.url);
const cfg = JSON.parse(readFileSync(at("config/nod.json"), "utf8")).kipps;
const url = `${cfg.base_url.replace(/\/$/, "")}/api/schema/?format=json`;
const res = await fetch(url, { signal: AbortSignal.timeout(cfg.timeout_ms * 4) });
if (!res.ok) {
  console.error(`schema read: HTTP ${res.status}; nothing written.`);
  process.exit(1);
}
const schema = await res.json();
const paths = Object.keys(schema.paths ?? {});
// A route path holds {campaign}; the schema names the same slot {campaign_uuid}. Compare with every {slot} made alike.
const shape = (p) => p.replace(/\{\w+\}/g, "{}");
const listed = new Set(paths.map(shape));
const text = JSON.stringify(schema);
const out = {
  read_at: new Date().toISOString(),
  source: "published Kipps API schema (GET /api/schema/?format=json, no key)",
  schema_version: schema.info?.version ?? null,
  paths_total: paths.length,
  speech_paths: paths.filter((p) => p.startsWith("/speech/")),
  routes: Object.fromEntries(
    Object.entries(cfg.voice.routes).map(([name, r]) => [name, { path: r.path, in_schema: listed.has(shape(r.path)), methods: Object.keys(schema.paths?.[paths.find((p) => shape(p) === shape(r.path))] ?? {}) }]),
  ),
  web_call_source_listed: text.includes('"WEB_CALL'),
  route_chosen: cfg.voice.route,
};
writeFileSync(at("evidence/spikes/S10-voice-routes.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify({ paths_total: out.paths_total, routes: Object.fromEntries(Object.entries(out.routes).map(([k, v]) => [k, v.in_schema])) }));
