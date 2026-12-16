import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";

// Who receives decision cards (D-N11). Numbers are personal data: they live in state/managers.json (git-ignored, 0600) or in
// the NOD_MANAGERS env value, never in config/ or the repository. Only the primary and backup managers listed there ever get a
// message the guest did not start. Guest numbers stay in memory for the life of one request (./phones.ts).

export const managerSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_-]*$/),
  name: z.string().min(1),
  role: z.enum(["primary", "backup"]),
  phone: z.string().regex(/^\+?\d{8,15}$/, "a number in international form"),
});
export type Manager = z.infer<typeof managerSchema>;
const listSchema = z.array(managerSchema);

export const managersFile = (env: NodeJS.ProcessEnv = process.env) => env.NOD_MANAGERS_FILE || "state/managers.json";

/** Read the list from NOD_MANAGERS (JSON) or the managers file. No list is a valid state: cards then fall back to handover. */
export function loadManagers(env: NodeJS.ProcessEnv = process.env): Manager[] {
  const file = managersFile(env);
  // A runtime path outside the build: tell the bundler not to trace it.
  const raw = env.NOD_MANAGERS ?? (existsSync(/* turbopackIgnore: true */ file) ? readFileSync(/* turbopackIgnore: true */ file, "utf8") : "[]");
  const r = listSchema.safeParse(JSON.parse(raw));
  if (!r.success) throw new Error(`managers list is invalid: ${r.error.issues.map((i) => i.path.join(".") + " " + i.message).join("; ")}`);
  return r.data;
}

export const digits = (phone: string) => phone.replace(/\D/g, "");

/** A salted hash for comparing or recording a number without keeping it (judges, S1). */
export const phoneHash = (phone: string, salt: string) => createHash("sha256").update(`${salt}:${digits(phone)}`).digest("hex");

export class Managers {
  constructor(readonly list: Manager[]) {}

  get primary() {
    return this.list.find((m) => m.role === "primary");
  }

  get backups() {
    return this.list.filter((m) => m.role === "backup");
  }

  /** Is this sender one of the managers? Compared on digits only. */
  isManager(phone: string | undefined) {
    return Boolean(phone && this.list.some((m) => digits(m.phone) === digits(phone)));
  }
}
