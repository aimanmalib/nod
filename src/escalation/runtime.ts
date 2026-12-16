import { settings } from "@/src/config/load";
import { openDb, type Db } from "@/src/db/open";
import { EventLog } from "@/src/events/log";
import { Sla, type SlaEffect } from "./sla";
import { EscalationStore } from "./store";

// The one SLA timer of the running server, started from instrumentation.ts. Kept on globalThis so a dev-server reload
// does not start a second timer against the same SQLite file.

type Desk = { db: Db; log: EventLog; store: EscalationStore; sla: Sla };
const slot = globalThis as typeof globalThis & { __nodDesk?: Desk };

export function startDesk(effect?: SlaEffect): Desk {
  if (slot.__nodDesk) return slot.__nodDesk;
  const db = openDb();
  const log = new EventLog(db);
  const store = new EscalationStore(db, log);
  const sla = new Sla(store, settings.nod, settings.escalation, effect).start();
  slot.__nodDesk = { db, log, store, sla };
  return slot.__nodDesk;
}
