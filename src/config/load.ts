import nodRaw from "@/config/nod.json";
import udaipurRaw from "@/config/property.udaipur.json";
import melakaRaw from "@/config/property.melaka.json";
import escalationRaw from "@/config/escalation.json";
import budgetRaw from "@/config/budget.json";
import enRaw from "@/config/lang/en.json";
import hiRaw from "@/config/lang/hi.json";
import msRaw from "@/config/lang/ms.json";
import taRaw from "@/config/lang/ta.json";
import type { z } from "zod";
import { crossCheck, type ConfigSet } from "./checks";
import { budgetSchema, escalationSchema, guestLangSchema, nodSchema, propertySchema } from "./schema";

// The one place the app reads config/. Values live in the JSON files; code only reads them.
// A file that breaks its schema or a cross-file rule throws here, so the build and every test stop on it.

/** Where each value lives, for /settings and for error messages. */
export const CONFIG_FILES = {
  nod: "config/nod.json",
  property: (id: string) => `config/property.${id}.json`,
  escalation: "config/escalation.json",
  budget: "config/budget.json",
  lang: (code: string) => `config/lang/${code}.json`,
} as const;

export type RawConfig = {
  nod: unknown;
  properties: Record<string, unknown>;
  escalation: unknown;
  budget: unknown;
  lang: Record<string, unknown>;
};

export const rawConfig = (): RawConfig => ({
  nod: nodRaw,
  properties: { udaipur: udaipurRaw, melaka: melakaRaw },
  escalation: escalationRaw,
  budget: budgetRaw,
  lang: { en: enRaw, hi: hiRaw, ms: msRaw, ta: taRaw },
});

export class ConfigError extends Error {
  constructor(public problems: string[]) {
    super(`Invalid config:\n- ${problems.join("\n- ")}`);
  }
}

/** Parse and check a whole set. Pure: tests pass in broken copies to prove each rule bites. */
export function parseConfig(raw: RawConfig): ConfigSet {
  const problems: string[] = [];
  const parse = <S extends z.ZodType>(schema: S, value: unknown, file: string): z.infer<S> => {
    const r = schema.safeParse(value);
    if (!r.success) for (const i of r.error.issues) problems.push(`${file}: ${i.path.join(".") || "(root)"}: ${i.message}`);
    return r.data as z.infer<S>;
  };
  const map = <S extends z.ZodType>(schema: S, rec: Record<string, unknown>, file: (k: string) => string) =>
    Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, parse(schema, v, file(k))]));

  const set: ConfigSet = {
    nod: parse(nodSchema, raw.nod, CONFIG_FILES.nod),
    properties: map(propertySchema, raw.properties, CONFIG_FILES.property),
    escalation: parse(escalationSchema, raw.escalation, CONFIG_FILES.escalation),
    budget: parse(budgetSchema, raw.budget, CONFIG_FILES.budget),
    lang: map(guestLangSchema, raw.lang, CONFIG_FILES.lang),
  };
  if (problems.length) throw new ConfigError(problems);
  const cross = crossCheck(set);
  if (cross.length) throw new ConfigError(cross);
  return set;
}

export const settings = parseConfig(rawConfig());

/** The active property: NOD_PROPERTY at run time, else config/nod.json. */
export function activeProperty(env: string | undefined = process.env.NOD_PROPERTY) {
  const id = env && settings.properties[env] ? env : settings.nod.property;
  return { id, file: CONFIG_FILES.property(id), property: settings.properties[id] };
}
