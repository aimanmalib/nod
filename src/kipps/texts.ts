import type { GuestLang, NodConfig, Property } from "@/src/config/schema";
import type { Decision } from "@/src/policy/types";

// Every word the server says to a guest comes from config/lang/<code>.json (D-N10): no translation on the server. A language
// without a file (Hinglish "hi-Latn", for one) gets the fallback file; inside the chat the agent still answers in the guest's own
// words. Template names follow kipps.guest_template, with Hinglish on the English template (D-N14).

export type Langs = Record<string, GuestLang>;

export type Vars = Record<string, string | number | null | undefined>;

/** "{room}" → value. A placeholder without a value is left out with its braces, never printed as "undefined". */
export const fill = (text: string, vars: Vars) => text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined || vars[k] === null ? "" : String(vars[k])));

/** The language file for a guest language code: exact match, else the fallback. */
export function textsFor(langs: Langs, code: string | undefined, fallback: string): { code: string; t: GuestLang } {
  const c = code && langs[code] ? code : fallback;
  return { code: c, t: langs[c] };
}

/** nod_request_status_<lang>: a language with an approved template keeps it, everything else gets the fallback's. */
export const guestTemplate = (k: NodConfig["kipps"], code: string | undefined) =>
  k.guest_template.replace("{lang}", code && k.template_langs.includes(code) ? code : k.template_lang_fallback);

/** ₹900 → "₹900": amounts in the property's currency symbol. */
export const money = (p: Property, n: number | string) => `${p.currency_symbol}${Number(n).toLocaleString("en-IN")}`;

export type HintContext = {
  property: Property;
  fields: Vars;
  /** Minutes until the guest hears back (the ladder's guest update step). */
  etaMin?: number;
  escalationId?: string;
  answer?: string;
};

/** The sentence the agent shows the guest for a decision. */
export function hintText(d: Decision, t: GuestLang, c: HintContext): string {
  const p = c.property;
  switch (d.kind) {
    case "auto": {
      const detail = { ...c.fields, ...(d.detail ?? {}) } as Vars;
      if (detail.amount !== undefined && detail.amount !== null) detail.amount = money(p, detail.amount);
      if (detail.price !== undefined && detail.price !== null) detail.price = money(p, detail.price);
      if (c.answer) detail.answer = c.answer;
      const done = t.done[d.type];
      return fill(t.hint.auto_done, { detail: done ? fill(done, detail) : "" });
    }
    case "needs_info":
      return fill(t.hint.needs_info, { field: d.missing.join(", ").replace(/_/g, " ") });
    case "refuse": {
      const charge = d.detail?.charge;
      const clause = charge ? `${d.clause.text} (${money(p, charge)})` : d.clause.text;
      return fill(t.hint.refused, { clause });
    }
    case "duplicate":
      // The internal request id stays out of the guest's sentence (D89: «esc_…» was quoted in the chat); the agent still gets it.
      return fill(t.hint.duplicate, {});
    case "busy":
      return t.hint.busy;
    case "manager":
      return fill(t.hint[d.hint], {
        eta_min: c.etaMin,
        escalation_id: c.escalationId,
        emergency: `${p.emergency.front_desk} · ${p.emergency.national_line}`,
      });
  }
}
