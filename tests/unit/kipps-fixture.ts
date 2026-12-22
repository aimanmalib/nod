import type { ContactsConfig } from "@/src/kipps/contacts-api";
import type { NodConfig } from "@/src/config/schema";
import { settings } from "@/src/config/load";
import { EscalationStore } from "@/src/escalation/store";
import { Sla } from "@/src/escalation/sla";
import { createContext } from "@/src/kipps/desk";
import { Managers, type Manager } from "@/src/kipps/managers";
import { NOW, world } from "./pms-fixture";

// A desk wired like the server's, on the frozen stay plan of pms-fixture.ts, with a fake Kipps behind an injected fetch.
// Secrets and numbers here are test values. Numbers are built from parts so no phone-shaped literal sits in the source.

export const ENV = {
  NOD_FN_SECRET: "fn-secret-for-tests-only-abcdefghijklmnop",
  NOD_LINK_SECRET: "link-secret-for-tests-only-abcdefghijklmnop",
  KIPPS_BASE_URL: "https://kipps.invalid/api",
  KIPPS_API_KEY: "test-key-not-real",
  KIPPS_ORG_ID: "org-test",
  NOD_PUBLIC_URL: "https://nod.invalid",
} as unknown as NodeJS.ProcessEnv;

export const phone = (last: string) => ["+91", "90000", "000", last].join("");
export const PRIMARY: Manager = { id: "duty", name: "Duty Manager", role: "primary", phone: phone("11") };
export const BACKUP: Manager = { id: "owner", name: "Owner", role: "backup", phone: phone("22") };
export const GUEST = phone("42");

/** Frozen FAQ, so the tests do not pin the owner's answers in config/. */
export const FAQ = [
  { topic: "wifi", question_en: "What is the wifi network and password?", answer_en: "Network T, password on the card." },
  { topic: "breakfast", question_en: "When is breakfast served?", answer_en: "From 07:30 to 10:30." },
];

export type Call = { url: string; method: string; headers: Record<string, string>; body: any };

/** A fake Kipps. `reply` decides each answer; the default accepts everything. */
export function fakeKipps(reply: (c: Call, n: number) => Response | Promise<Response> = () => Response.json({ ok: true })) {
  const calls: Call[] = [];
  const fetcher = (async (url: string, init: RequestInit = {}) => {
    const c: Call = {
      url: String(url),
      method: init.method ?? "GET",
      headers: (init.headers ?? {}) as Record<string, string>,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(c);
    return reply(c, calls.length);
  }) as typeof fetch;
  return { fetcher, calls };
}

export function deskCtx(
  o: { reply?: Parameters<typeof fakeKipps>[0]; managers?: Manager[]; env?: NodeJS.ProcessEnv; nod?: (n: NodConfig) => NodConfig; path?: string } = {},
) {
  // The board archive frozen off, so the owner's archive date in config/nod.json hides no request these tests open.
  const base: NodConfig = { ...settings.nod, board: { ...settings.nod.board, archive_before: null, judge_unanswered_after_min: null } };
  const nod = o.nod ? o.nod(base) : base;
  const clock = { t: NOW.getTime() };
  const now = () => new Date(clock.t);
  const w = world(o.path ?? ":memory:", now);
  const store = new EscalationStore(w.db, w.log, now);
  const sla = new Sla(store, nod, settings.escalation);
  const kipps = fakeKipps(o.reply);
  const ctx = createContext({
    db: w.db,
    log: w.log,
    store,
    sla,
    pms: w.pms,
    fetcher: kipps.fetcher,
    env: { ...ENV, ...o.env },
    now,
    managers: new Managers(o.managers ?? [PRIMARY, BACKUP]),
    policy: { ...w.cfg, property: { ...w.cfg.property, faq: FAQ } },
  });
  // Contacts frozen off, so turning them on in config/nod.json adds no calls to tests that count Kipps calls.
  ctx.nod = { ...nod, kipps: { ...nod.kipps, contacts: CONTACTS } };
  return { ctx, clock, calls: kipps.calls, w };
}

/** Let the SLA effects (run on a later microtask) finish. */
export const settle = () => new Promise((r) => setTimeout(r, 0));

/** Kipps Contacts config frozen for tests, so an owner's edit of paths or field names in config/nod.json turns nothing red. */
export const CONTACTS: ContactsConfig = {
  enabled: false,
  tag: "nod:{type}:{outcome}",
  paths: { contacts: "/c/contacts/", fields: "/c/fields/", assignees: "/c/assignees/" },
  phone_query: "search",
  body: { phone: "phone_number", tags: "tags", fields: "custom_fields", field_name: "name", field_type: "type", field_options: "options", assignee: "assignee" },
  fields: {
    booking_code: { name: "booking_code", type: "text" },
    room: { name: "room", type: "text" },
    guest_lang: { name: "guest_lang", type: "text" },
    last_request: { name: "last_request", type: "text" },
    request_status: { name: "request_status", type: "text" },
    csat: { name: "csat", type: "number" },
    stage: { name: "stage", type: "single_select", options: ["new", "in_progress", "waiting_manager", "decided", "closed", "reopened"] },
  },
  stage: {
    lookup: "new",
    by_state: {
      draft: "in_progress",
      incomplete: "in_progress",
      sent: "waiting_manager",
      reminded: "waiting_manager",
      backup: "waiting_manager",
      voice: "waiting_manager",
      decided: "decided",
      executed: "decided",
      closed: "closed",
      expired: "closed",
    },
    stays_open: "in_progress",
    reopened: "reopened",
  },
  assignee: { member: "", on_stages: ["waiting_manager"] },
  read: { fields: ["room", "guest_lang", "stage"] as ("room" | "guest_lang" | "stage" | "last_request" | "request_status")[] },
  dashboard_url: "https://contacts.invalid/",
};
