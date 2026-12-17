import type { Use } from "./budget";
import type { CallResult } from "./client";
import type { Ctx } from "./desk";
import { digits } from "./managers";

// The Kipps Contacts API (D-N17): custom field definitions and one contact per guest number.
//   ensureCustomFields  GET the field list, POST each configured field that is missing (a select field with its options).
//                       Once per process when it succeeds.
//   readContact         GET contacts?<phone_query>=<number>; the custom fields of the match by digits (guest_context, D38).
//   upsertContact       GET contacts?<phone_query>=<number>; a match by digits is PATCHed at <id>/ with the old tags kept,
//                       otherwise one contact is POSTed. Calls for one number run one after another, so two writes never
//                       create two contacts. `top` adds keys outside the field map (the assignee, ./contacts-stage.ts).
// Paths, query and body key names are config (config/nod.json kipps.contacts); the server only fills them in. Nothing here
// throws or logs: the caller (./contacts.ts) turns the result into an event without the number (D-N11).

export type ContactsConfig = Ctx["nod"]["kipps"]["contacts"];
export type FieldKey = keyof ContactsConfig["fields"];
export type Values = Partial<Record<FieldKey, string | number>>;

type Item = Record<string, unknown>;
export type Step = "fields" | "find" | "create" | "update";
export type Saved = { ok: true; how: "created" | "updated"; new_fields: number } | { ok: false; step: Step; reason: string; status?: number };

/** Rows of a list answer: a bare array, or DRF-style `{ count, results }` (measured 16 Dec on the contacts list). */
export function rows(data: unknown): Item[] {
  const list = Array.isArray(data) ? data : data && typeof data === "object" ? (data as Item).results : null;
  return Array.isArray(list) ? list.filter((x): x is Item => Boolean(x) && typeof x === "object") : [];
}

/** A tag or field written as a string or as `{ name }`. */
const nameOf = (x: unknown) => (typeof x === "string" ? x : x && typeof x === "object" && typeof (x as Item).name === "string" ? String((x as Item).name) : null);

const names = (list: unknown): string[] => (Array.isArray(list) ? list.map(nameOf).filter((n): n is string => Boolean(n)) : []);

const fail = (step: Step, r: Extract<CallResult, { ok: false }>): Saved => ({ ok: false, step, reason: r.reason, ...(r.status ? { status: r.status } : {}) });

const ready = new WeakMap<Ctx, number>();

/** Create the configured custom fields Kipps does not have yet. Returns how many were created, or the failed step. */
export async function ensureCustomFields(ctx: Ctx, use: Use): Promise<{ ok: true; created: number } | Extract<Saved, { ok: false }>> {
  if (ready.has(ctx)) return { ok: true, created: 0 };
  const cfg = ctx.nod.kipps.contacts;
  const list = await ctx.client.request("GET", cfg.paths.fields, use);
  if (!list.ok) return fail("fields", list) as Extract<Saved, { ok: false }>;
  const have = new Set(rows(list.data).map((f) => nameOf(f)?.toLowerCase()));
  let created = 0;
  for (const f of Object.values(cfg.fields)) {
    if (have.has(f.name.toLowerCase())) continue;
    const options = "options" in f ? { [cfg.body.field_options]: f.options } : {};
    const r = await ctx.client.request("POST", cfg.paths.fields, use, { [cfg.body.field_name]: f.name, [cfg.body.field_type]: f.type, ...options });
    if (!r.ok) return fail("fields", r) as Extract<Saved, { ok: false }>;
    created++;
  }
  ready.set(ctx, created);
  return { ok: true, created };
}

/** The custom field body: Kipps field names from config, empty values left out. */
export function fieldBody(cfg: ContactsConfig, values: Values): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(values)) {
    const f = cfg.fields[k as FieldKey];
    if (f && v !== undefined && v !== null && v !== "") out[f.name] = v;
  }
  return out;
}

/** The contact with this number in a list answer, compared on digits only. */
export function findContact(cfg: ContactsConfig, data: unknown, phone: string): Item | null {
  const want = digits(phone);
  return rows(data).find((c) => typeof c[cfg.body.phone] === "string" && digits(String(c[cfg.body.phone])) === want) ?? null;
}

const queues = new WeakMap<Ctx, Map<string, Promise<unknown>>>();

/** Run `job` after any earlier job for the same number has finished. */
function serial<T>(ctx: Ctx, phone: string, job: () => Promise<T>): Promise<T> {
  const q = queues.get(ctx) ?? new Map<string, Promise<unknown>>();
  queues.set(ctx, q);
  const k = digits(phone);
  const run = (q.get(k) ?? Promise.resolve()).then(job, job);
  const tail = run.catch(() => undefined);
  q.set(k, tail);
  void tail.then(() => q.get(k) === tail && q.delete(k));
  return run;
}

export type Read = { ok: true; found: false } | { ok: true; found: true; fields: Item } | { ok: false; reason: string; status?: number };

/** The custom fields saved on the contact with this number (compared on digits), or found: false. Never throws. */
export async function readContact(ctx: Ctx, phone: string, use: Use): Promise<Read> {
  const cfg = ctx.nod.kipps.contacts;
  const r = await ctx.client.request("GET", `${cfg.paths.contacts}?${cfg.phone_query}=${encodeURIComponent(phone)}`, use);
  if (!r.ok) return { ok: false, reason: r.reason, ...(r.status ? { status: r.status } : {}) };
  const contact = findContact(cfg, r.data, phone);
  if (!contact) return { ok: true, found: false };
  const had = contact[cfg.body.fields];
  return { ok: true, found: true, fields: had && typeof had === "object" && !Array.isArray(had) ? (had as Item) : {} };
}

/** Save the guest's contact: fields first, then find by number and PATCH (old tags kept) or POST. */
export function upsertContact(ctx: Ctx, phone: string, values: Values, tags: string[], use: Use, top: Item = {}): Promise<Saved> {
  return serial(ctx, phone, async () => {
    const cfg = ctx.nod.kipps.contacts;
    const fields = await ensureCustomFields(ctx, use);
    if (!fields.ok) return fields;
    const new_fields = fields.created;
    const found = await ctx.client.request("GET", `${cfg.paths.contacts}?${cfg.phone_query}=${encodeURIComponent(phone)}`, use);
    if (!found.ok) return fail("find", found);
    const contact = findContact(cfg, found.data, phone);
    const body: Item = { ...top, [cfg.body.fields]: fieldBody(cfg, values) };
    if (!contact) {
      const r = await ctx.client.request("POST", cfg.paths.contacts, use, { [cfg.body.phone]: phone, ...body, [cfg.body.tags]: tags });
      return r.ok ? { ok: true, how: "created", new_fields } : fail("create", r);
    }
    if (contact.id === undefined || contact.id === null) return { ok: false, step: "update", reason: "no_id" };
    // A PATCH may replace the whole field map, so the fields Nod does not write this time (csat, room) are sent back as they were.
    const had = contact[cfg.body.fields];
    if (had && typeof had === "object" && !Array.isArray(had)) body[cfg.body.fields] = { ...(had as Item), ...fieldBody(cfg, values) };
    const old = names(contact[cfg.body.tags]);
    const add = tags.filter((t) => !old.includes(t));
    if (add.length) body[cfg.body.tags] = [...old, ...add];
    const r = await ctx.client.request("PATCH", `${cfg.paths.contacts}${encodeURIComponent(String(contact.id))}/`, use, body);
    return r.ok ? { ok: true, how: "updated", new_fields } : fail("update", r);
  });
}
