import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import { config } from "@/lib/config";

// All visible text lives in messages/*.json. Add a language: add the file, list it here and in kit.config.json.
export const dictionaries = { en, ms } as const;
export type Locale = keyof typeof dictionaries;
export type Messages = typeof en;
export type Vars = Record<string, string | number>;
export type T = (key: string, vars?: Vars) => string;

export const LOCALE_COOKIE = "lang";
export const isLocale = (v: string | undefined): v is Locale => !!v && v in dictionaries && config.locales.includes(v);
export const defaultLocale: Locale = isLocale(config.defaultLocale) ? config.defaultLocale : "en";

/** `{name}` and `{event}` are always available, so copy never hard-codes the product or the event. */
const shared: Vars = { name: config.name, event: config.event };

export function createT(messages: Messages): T {
  return (key, vars) => {
    let node: unknown = messages;
    for (const part of key.split(".")) node = (node as Record<string, unknown> | undefined)?.[part];
    if (typeof node !== "string") {
      console.error(`[i18n] missing message: ${key}`);
      return key;
    }
    const all = { ...shared, ...vars };
    return node.replace(/\{(\w+)\}/g, (whole, name) => (name in all ? String(all[name]) : whole));
  };
}
