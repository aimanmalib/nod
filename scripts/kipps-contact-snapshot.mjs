// npm run kipps:contact -- --tag before|after [--write] — what the Kipps Contacts list says about the live-run guest (X1 (2), X2b).
// One read-only GET (contacts?<phone_query>=<number>), no credits. The guest is the number in NOD_LIVE_GUEST; it is matched on
// digits and never printed or written. Kept: the contact id as a salted sha256 (NOD_LINK_SECRET), the Nod custom fields from
// config/nod.json kipps.contacts.fields (stage, request_status, ...; booking_code and room only as "set"/"empty"), tag names
// starting with "nod:", and the contact's own update time when Kipps sends one. Nothing else (no name, no number, no org id).
// Run:  set -a; . state/kipps.env; set +a; NOD_LIVE_GUEST=... NOD_LINK_SECRET=... npm run kipps:contact -- --tag before --write
// Without the guest's number: --contact <16-hex hash from an earlier reading> pages through the plain contact list (at most
// kipps.contacts.snapshot_pages_max GETs, following "next") and matches the contact whose salted id hash is that value.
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

const rowsOf = (list) => (Array.isArray(list) ? list : Array.isArray(list?.results) ? list.results : []);

// want = { phone } (digits match) or { hash } (salted id hash from an earlier reading); a bare string is a phone.
export function snapshot(list, want, salt) {
  const w = typeof want === "string" ? { phone: want } : want;
  const rows = rowsOf(list);
  const hit = rows.find((r) =>
    !r ? false : w.hash ? r.id != null && hash(salt, String(r.id)) === w.hash : typeof r[c.body.phone] === "string" && digits(r[c.body.phone]) === digits(w.phone),
  );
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
  const byHash = arg("--contact");
  const { KIPPS_API_KEY: key, NOD_LIVE_GUEST: guest, NOD_LINK_SECRET: salt } = process.env;
  if (!tag || !/^[a-z0-9-]{1,20}$/.test(tag)) fail("--tag <before|after|...> is required (a-z, 0-9, -).");
  if (byHash !== null && !/^[0-9a-f]{16}$/.test(byHash)) fail("--contact takes the 16-hex hash an earlier reading wrote.");
  if (byHash !== null && !(c.snapshot_pages_max > 0)) fail("config/nod.json kipps.contacts.snapshot_pages_max must be set for --contact.");
  if (!key || !salt || (!guest && !byHash)) fail("KIPPS_API_KEY, NOD_LINK_SECRET and NOD_LIVE_GUEST (or --contact <hash>) must be set; nothing read.");
  const base = (process.env.KIPPS_BASE_URL || cfg.base_url).replace(/\/$/, "");
  const style = cfg.auth[0];
  const headers = Object.fromEntries(Object.entries(style.headers).map(([k, v]) => [k, v.replace("{key}", key).replace("{org}", process.env.KIPPS_ORG_ID ?? "")]));
  const get = async (url) => {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(cfg.timeout_ms * 4) });
    let body = null;
    try {
      body = await res.json();
    } catch {}
    return { status: res.status, body };
  };
  let read;
  let found = { found: false };
  if (byHash) {
    let url = `${base}${c.paths.contacts}`;
    const statuses = [];
    let rows = 0;
    for (let page = 0; url && page < c.snapshot_pages_max; page++) {
      const r = await get(url);
      statuses.push(r.status);
      rows += rowsOf(r.body).length;
      found = snapshot(r.body, { hash: byHash }, salt);
      if (found.found || r.status !== 200) break;
      url = typeof r.body?.next === "string" && r.body.next.startsWith(base) ? r.body.next : null;
    }
    read = { method: "GET", path: c.paths.contacts, matched_on: "salted contact id hash", pages: statuses.length, rows_seen: rows, status: statuses.at(-1) };
  } else {
    const r = await get(`${base}${c.paths.contacts}?${c.phone_query}=${encodeURIComponent(digits(guest))}`);
    read = { method: "GET", path: c.paths.contacts, query: c.phone_query, status: r.status };
    found = snapshot(r.body, { phone: guest }, salt);
  }
  const out = {
    measured_at: new Date().toISOString(),
    tag,
    read,
    credits_spent: 0,
    guest: "live-run guest chat (number not kept)",
    ...found,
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
