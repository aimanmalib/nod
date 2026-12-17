import { CONTACTS, deskCtx, type Call } from "./kipps-fixture";

// The Contacts API (D-N17, D32) as a fake Kipps that keeps contacts, custom fields and org members like the real list answers
// (`{ count, next, previous, results }`, measured 16 Dec). Paths and keys come from the frozen CONTACTS config.

export type Contact = { id: number; phone_number: string; tags: unknown[]; custom_fields: Record<string, unknown>; assignee?: unknown };

/** A fake Kipps holding custom fields, contacts and org members; `fail` answers a call with that status instead. */
export function kipps(o: { fail?: (c: Call) => number | null; members?: { id: number | string; name: string }[] } = {}) {
  const fields: { id: number; name: string; type: string; options?: string[] }[] = [];
  const contacts: Contact[] = [];
  const page = <T,>(results: T[]) => Response.json({ count: results.length, next: null, previous: null, results });
  const reply = (c: Call) => {
    const code = o.fail?.(c);
    if (code) return new Response("{}", { status: code });
    const u = new URL(c.url);
    const path = u.pathname.replace(/^\/api/, "");
    if (path === CONTACTS.paths.fields) {
      if (c.method === "GET") return page(fields);
      fields.push({ id: fields.length + 1, ...c.body });
      return Response.json(fields.at(-1), { status: 201 });
    }
    if (path === CONTACTS.paths.assignees) return page(o.members ?? []);
    if (path === CONTACTS.paths.contacts) {
      if (c.method === "GET") return page(contacts.filter((x) => x.phone_number === u.searchParams.get(CONTACTS.phone_query)));
      contacts.push({ id: contacts.length + 7, tags: [], custom_fields: {}, ...c.body });
      return Response.json(contacts.at(-1), { status: 201 });
    }
    const m = path.match(/^\/c\/contacts\/(\d+)\/$/);
    const one = m && contacts.find((x) => x.id === Number(m[1]));
    if (one && c.method === "PATCH") {
      Object.assign(one, c.body);
      return Response.json(one);
    }
    return Response.json({ ok: true });
  };
  const d = deskCtx({ reply });
  d.ctx.nod = { ...d.ctx.nod, kipps: { ...d.ctx.nod.kipps, contacts: { ...CONTACTS, enabled: true } } };
  const api = () => d.calls.filter((c) => c.url.includes("/c/")).map((c) => `${c.method} ${new URL(c.url).pathname.replace(/^\/api/, "")}`);
  const events = (kind: string) => d.ctx.log.list().filter((e) => e.kind === kind);
  return { ...d, fields, contacts, api, events };
}
