import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { hasPhone } from "./mask";
import type { EventLog } from "./log";

// Exports the event log as one JSON file for evidence/ (numbers in the README, video and deck come only from there).
// The export says the data is fictional, carries its own count, and is checked before it is written: a file that fails
// the schema, or holds anything that looks like a phone number, is never written.

export const EXPORT_FORMAT = "nod-events/1";

const value = z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.string())]);

export const exportSchema = z
  .object({
    format: z.literal(EXPORT_FORMAT),
    exported_at: z.iso.datetime(),
    property: z.string().min(1),
    fictional: z.literal(true),
    count: z.number().int().nonnegative(),
    kinds: z.record(z.string(), z.number().int().positive()),
    events: z.array(
      z.object({
        id: z.number().int().positive(),
        at: z.iso.datetime(),
        kind: z.string().regex(/^[a-z]+(\.[a-z_]+)+$/),
        booking_code: z.string().nullable(),
        ref: z.string().nullable(),
        data: z.record(z.string(), value),
      }),
    ),
  })
  .refine((e) => e.count === e.events.length, { message: "count must equal the number of events" })
  .refine((e) => e.events.every((x, i) => i === 0 || x.id > e.events[i - 1].id), { message: "events must be in id order" });

export type EventsExport = z.infer<typeof exportSchema>;

export function buildExport(log: EventLog, property: string, now: Date = new Date()): EventsExport {
  const events = log.list();
  const kinds: Record<string, number> = {};
  for (const e of events) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
  return { format: EXPORT_FORMAT, exported_at: now.toISOString(), property, fictional: true, count: events.length, kinds, events };
}

/** Problems with an export, empty when it may be written. */
export function checkExport(doc: unknown): string[] {
  const r = exportSchema.safeParse(doc);
  const problems = r.success ? [] : r.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
  if (hasPhone(JSON.stringify(doc))) problems.push("contains a phone number");
  return problems;
}

/** Write evidence/events-<name>.json (or into dir). Returns the path. Throws, writing nothing, when the export is not valid. */
export function writeExport(doc: EventsExport, name: string, dir = "evidence"): string {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`export name "${name}" must be lower case letters, digits and dashes`);
  const problems = checkExport(doc);
  if (problems.length) throw new Error(`event export not written:\n- ${problems.join("\n- ")}`);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `events-${name}.json`);
  writeFileSync(path, `${JSON.stringify(doc, null, 2)}\n`);
  return path;
}
