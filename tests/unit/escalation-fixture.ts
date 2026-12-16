import { settings } from "@/src/config/load";
import { openDb } from "@/src/db/open";
import type { Card } from "@/src/escalation/card";
import { Sla } from "@/src/escalation/sla";
import { EscalationStore, type NewEscalation } from "@/src/escalation/store";
import { EventLog } from "@/src/events/log";

// A desk on its own SQLite file with a clock the test moves by hand. Requests are fictional and frozen here, so the
// tests pin behaviour, not the demo data.

export const T0 = Date.parse("2026-12-16T06:00:00Z");
export const okCard: Card = { ok: true, template: "nod_manager_card_en", params: Array(8).fill("x"), body: "x", words: 1 };

export function desk(path = ":memory:", clock = { t: T0 }) {
  const db = openDb(path);
  const now = () => new Date(clock.t);
  const log = new EventLog(db, now);
  const store = new EscalationStore(db, log, now);
  const sla = new Sla(store, settings.nod, settings.escalation);
  return { db, log, store, sla, clock };
}

export const req = (over: Partial<NewEscalation> = {}): NewEscalation => ({
  type: "room_move",
  priority: "P1",
  dedupe_key: "room_move:nod-0001",
  booking_code: "NOD-0001",
  guest_lang: "hi",
  guest_text: "AC kharab hai, room badal do",
  ask_en: "The AC is broken; move me to another room",
  tried: "No clean standard room is free",
  ...over,
});
