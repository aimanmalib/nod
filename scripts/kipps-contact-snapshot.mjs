// npm run kipps:contact -- --tag before|after [--write] — what the Kipps Contacts list says about the live-run guest (X1 (2), X2b).
// One read-only GET (contacts?<phone_query>=<number>), no credits. The guest is the number in NOD_LIVE_GUEST; it is matched on
// digits and never printed or written. Kept: the contact id as a salted sha256 (NOD_LINK_SECRET), the Nod custom fields from
// config/nod.json kipps.contacts.fields (stage, request_status, ...; booking_code and room only as "set"/"empty"), tag names
// starting with "nod:", and the contact's own update time when Kipps sends one. Nothing else (no name, no number, no org id).
// Run:  set -a; . state/kipps.env; set +a; NOD_LIVE_GUEST=... NOD_LINK_SECRET=... npm run kipps:contact -- --tag before --write
// --write saves evidence/live/<YYYYMMDD>-contact-<tag>.json (UTC date of the reading).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const cfg = JSON.parse(readFileSync(new URL("../config/nod.json", import.meta.url), "utf8")).kipps;
const c = cfg.contacts;
const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : null;
};
const fail = (m) => {
  console.error(m);
  process.exit(2);
};
const digits = (s) => String(s).replace(/\D/g, "");
const hash = (salt, s) => createHash("sha256").update(`${salt}:${s}`).digest("hex").slice(0, 16);
// Fields that could carry what a guest typed or which room they are in: presence only.
const PRESENCE_ONLY = new Set(["booking_code", "room", "last_request"]);

export function snapshot(list, want, salt) {
  const rows = Array.isArray(list) ? list : Array.isArray(list?.results) ? list.results : [];
  const hit = rows.find((r) => r && typeof r[c.body.phone] === "string" && digits(r[c.body.phone]) === digits(want));
  if (!hit) return { found: false };
  const custom = hit[c.body.fields] && typeof hit[c.body.fields] === "object" ? hit[c.body.fields] : {};
  const fields = {};
  for (const f of Object.values(c.fields)) {
    const v = custom[f.name];
    const empty = v === undefined || v === null || v === "";
    fields[f.name] = PRESENCE_ONLY.has(f.name) ? (empty ? "empty" : "set") : empty ? null : v;
  }
  const tagName = (t) => (typeof t === "string" ? t : t && typeof t.name === "string" ? t.name : null);
  const tags = (Array.isArray(hit[c.body.tags]) ? hit[c.body.tags] : []).map(tagName).filter((t) => t && t.startsWith("nod:"));
  const updated = ["updated_at", "modified_at", "last_updated"].map((k) => hit[k]).find((v) => typeof v === "string") ?? null;
  return { found: true, contact: hash(salt, String(hit.id ?? "")), fields, nod_tags: tags.sort(), contact_updated_at: updated };
}

async function main() {
  const tag = arg("--tag");
  const { KIPPS_API_KEY: key, NOD_LIVE_GUEST: guest, NOD_LINK_SECRET: salt } = process.env;
  if (!tag || !/^[a-z0-9-]{1,20}$/.test(tag)) fail("--tag <before|after|...> is required (a-z, 0-9, -).");
  if (!key || !guest || !salt) fail("KIPPS_API_KEY, NOD_LIVE_GUEST and NOD_LINK_SECRET must be set; nothing read.");
  const base = (process.env.KIPPS_BASE_URL || cfg.base_url).replace(/\/$/, "");
  const style = cfg.auth[0];
  const headers = Object.fromEntries(Object.entries(style.headers).map(([k, v]) => [k, v.replace("{key}", key).replace("{org}", process.env.KIPPS_ORG_ID ?? "")]));
  const url = `${base}${c.paths.contacts}?${c.phone_query}=${encodeURIComponent(digits(guest))}`;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(cfg.timeout_ms * 4) });
  let body = null;
  try {
    body = await res.json();
  } catch {}
  const out = {
    measured_at: new Date().toISOString(),
    tag,
    read: { method: "GET", path: c.paths.contacts, query: c.phone_query, status: res.status },
    credits_spent: 0,
    guest: "live-run guest chat (number not kept)",
    ...snapshot(body, guest, salt),
  };
  console.log(JSON.stringify(out, null, 2));
  if (process.argv.includes("--write")) {
    const day = out.measured_at.slice(0, 10).replace(/-/g, "");
    const file = new URL(`../evidence/live/${day}-contact-${tag}.json`, import.meta.url);
    writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
    console.error(`wrote evidence/live/${day}-contact-${tag}.json`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
