import kit from "@/kit.config.json";
import { settings } from "@/src/config/load";
import type { NodConfig } from "@/src/config/schema";
import type { Db } from "@/src/db/open";
import { linkSecret } from "@/src/escalation/links";
import { startDesk } from "@/src/escalation/runtime";
import type { Sla } from "@/src/escalation/sla";
import type { EscalationStore } from "@/src/escalation/store";
import type { EventLog } from "@/src/events/log";
import { CsatStore } from "@/src/csat/store";
import { FixCheckStore } from "@/src/fixcheck/store";
import { startCsat } from "@/src/csat/runner";
import { startWatch } from "@/src/watch/runner";
import { FollowupOutbox } from "@/src/followup/outbox";
import { ladderEffect } from "@/src/followup/runner";
import { LearnStore } from "@/src/learn/store";
import { policyConfig } from "@/src/policy/engine";
import { HourWindow } from "@/src/policy/rate";
import type { PolicyConfig } from "@/src/policy/types";
import { SqlitePms } from "@/src/pms/sqlite";
import { startAlerts } from "./alert";
import { BudgetGuard } from "./budget";
import { KippsClient, kippsEnv } from "./client";
import { loadManagers, Managers } from "./managers";
import { PhoneBook } from "./phonebook";
import type { Langs } from "./texts";

// Everything an API function needs, built once per server process on top of the SLA desk (src/escalation/runtime.ts), so
// the routes, the timer and the property system share one SQLite connection. Tests build their own with createContext.

export type Ctx = {
  db: Db;
  log: EventLog;
  store: EscalationStore;
  sla: Sla;
  pms: SqlitePms;
  client: KippsClient;
  guard: BudgetGuard;
  managers: Managers;
  policy: PolicyConfig;
  nod: NodConfig;
  langs: Langs;
  rate: HourWindow;
  /** Ladder messages waiting for n8n when sla.runner is "n8n" (src/followup, D-N16). */
  outbox: FollowupOutbox;
  /** Answers a manager taught once (src/learn/store.ts). */
  learn: LearnStore;
  /** The one satisfaction question after a request closes (src/csat). */
  csat: CsatStore;
  /** «Is it working now?» after an approved room move or repair (src/fixcheck, D34). */
  fixChecks: FixCheckStore;
  /** Guest numbers by escalation id, kept in SQLite so a restart mid-request keeps them (Z9, D92; Menindih D-N11). */
  phones: PhoneBook;
  /** Site origin for decision links: NOD_PUBLIC_URL, else kit.config.json url. */
  origin: string;
  secret: string;
  now: () => Date;
};

export type Parts = Pick<Ctx, "db" | "log" | "store" | "sla"> & {
  fetcher?: typeof fetch;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
  managers?: Managers;
  policy?: PolicyConfig;
  pms?: SqlitePms;
};

export function createContext(p: Parts): Ctx {
  const env = p.env ?? process.env;
  const now = p.now ?? (() => new Date());
  const policy = p.policy ?? policyConfig(env.NOD_PROPERTY);
  const guard = new BudgetGuard(settings.budget, (r) => p.log.append({ kind: "kipps.wallet", data: { ...r } }));
  const ctx: Ctx = {
    ...p,
    pms: p.pms ?? new SqlitePms({ db: p.db, property: policy.property, log: p.log, now, sandbox: settings.nod.judge.code_prefix }),
    guard,
    client: new KippsClient(settings.nod.kipps, kippsEnv(env), guard, p.fetcher ?? fetch),
    managers: p.managers ?? managersOrNone(env),
    policy,
    nod: settings.nod,
    langs: settings.lang,
    rate: new HourWindow(),
    learn: new LearnStore(p.db, p.log, settings.nod.learn, now),
    outbox: new FollowupOutbox(p.db, p.log, now),
    csat: new CsatStore(p.db, p.log, now),
    fixChecks: new FixCheckStore(p.db, p.log, now),
    phones: new PhoneBook(p.db, now),
    origin: env.NOD_PUBLIC_URL || kit.url,
    secret: linkSecret(env.NOD_LINK_SECRET),
    now,
  };
  p.sla.setEffect(ladderEffect(ctx));
  return ctx;
}

const slot = globalThis as typeof globalThis & { __nodCtx?: Ctx };

/** The running server's context. The first call starts the desk and wires the SLA ladder to Kipps. */
export function nodContext(): Ctx {
  if (slot.__nodCtx) return slot.__nodCtx;
  // The desk's first tick (steps that came due while the server was down) runs inside startDesk, before the context exists.
  // Effects run on a later microtask, by which time `ctx` is set, so those steps still reach Kipps.
  let ctx: Ctx | undefined;
  const desk = startDesk((esc, step) => (ctx ? ladderEffect(ctx)(esc, step) : undefined));
  ctx = createContext(desk);
  slot.__nodCtx = ctx;
  startCsat(ctx);
  startWatch(ctx);
  startAlerts(ctx);
  return ctx;
}

function managersOrNone(env: NodeJS.ProcessEnv): Managers {
  try {
    return new Managers(loadManagers(env));
  } catch (e) {
    console.error("nod: no decision cards will be sent:", e instanceof Error ? e.message : e);
    return new Managers([]);
  }
}
