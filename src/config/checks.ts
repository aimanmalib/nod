import type { Budget, EscalationConfig, GuestLang, NodConfig, Property } from "./schema";

/** Everything the loader validates, before cross-file checks. */
export type ConfigSet = {
  nod: NodConfig;
  properties: Record<string, Property>;
  escalation: EscalationConfig;
  budget: Budget;
  lang: Record<string, GuestLang>;
};

const placeholders = (s: string) => [...s.matchAll(/\{\{?\w+\}?\}/g)].map((m) => m[0]).sort().join(" ");

const leaves = (node: unknown, prefix = ""): [string, string][] =>
  typeof node === "string"
    ? [[prefix, node]]
    : Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));

/** Rules that span files. Returns one sentence per problem; an empty list means the set is consistent. */
export function crossCheck(c: ConfigSet): string[] {
  const problems: string[] = [];
  const say = (file: string, msg: string) => problems.push(`${file}: ${msg}`);

  if (!c.properties[c.nod.property]) say("config/nod.json", `property "${c.nod.property}" has no config/property.${c.nod.property}.json`);
  if (!c.properties[c.nod.property]?.enabled) say("config/nod.json", `property "${c.nod.property}" is not enabled`);

  const card = c.nod.card.body;
  const slots = [...card.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
  if (slots.join() !== "1,2,3,4,5,6,7,8") say("config/nod.json", "card.body must use the eight slots {{1}} to {{8}} once each, in order");
  const short = c.nod.card.short;
  const shortSlots = [...short.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
  if (shortSlots.join() !== short.slots.map((_, i) => i + 1).join())
    say("config/nod.json", `card.short.body must use {{1}} to {{${short.slots.length}}} once each, in order (one per card.short.slots)`);
  // The link rides in exactly one place: a body slot named link, or the URL button (D44).
  if (short.slots.includes("link") === Boolean(short.button))
    say("config/nod.json", "card.short needs the link in exactly one place: a slot named link or a button, not both or neither");
  if (![c.nod.card.full_template, short.template].includes(c.nod.card.template))
    say("config/nod.json", `card.template "${c.nod.card.template}" is neither card.full_template nor card.short.template`);
  for (const [key, body] of [["card.body", card], ["card.short.body", short.body]]) {
    const valid = body.match(/valid (\d+) hours?/);
    if (valid && Number(valid[1]) * 60 !== c.nod.links.ttl_min)
      say("config/nod.json", `${key} says the link is valid ${valid[1]} hours but links.ttl_min is ${c.nod.links.ttl_min}`);
  }

  for (const [pid, p] of Object.entries(c.properties)) {
    const file = `config/property.${pid}.json`;
    if (p.id !== pid) say(file, `id "${p.id}" does not match the file name`);
    const types = new Set(p.room_types.map((t) => t.id));
    for (const r of p.rooms) if (!types.has(r.type)) say(file, `room ${r.number} has unknown type "${r.type}"`);
    const numbers = p.rooms.map((r) => r.number);
    if (new Set(numbers).size !== numbers.length) say(file, "a room number appears twice");
    const lc = p.thresholds.late_checkout;
    if (lc.auto_until > lc.manager_until) say(file, "late_checkout.auto_until is later than manager_until");
  }

  for (const [type, t] of Object.entries(c.escalation.types)) {
    if (!c.escalation.priorities.includes(t.priority)) say("config/escalation.json", `${type}.priority ${t.priority} is not listed in priorities`);
    if (t.raise && t.raise.to >= t.priority) say("config/escalation.json", `${type}.raise.to must be more urgent than ${t.priority}`);
    for (const [lang, l] of Object.entries(c.lang)) {
      for (const o of t.offers) if (!l.offer[o]) say(`config/lang/${lang}.json`, `offer.${o} (used by ${type}) has no text`);
      for (const r of t.decline_reasons) if (!l.decline_reason[r]) say(`config/lang/${lang}.json`, `decline_reason.${r} (used by ${type}) has no text`);
      if (t.auto && !l.done[type as keyof typeof l.done]) say(`config/lang/${lang}.json`, `done.${type} (the desk can do it alone) has no text`);
    }
  }

  const k = c.nod.kipps;
  if (!k.template_langs.includes(k.template_lang_fallback)) say("config/nod.json", `kipps.template_lang_fallback "${k.template_lang_fallback}" is not in template_langs`);
  if (!c.nod.csat.template_langs.includes(k.template_lang_fallback)) say("config/nod.json", `csat.template_langs has no template for the fallback "${k.template_lang_fallback}"`);
  for (const l of c.nod.csat.template_langs) if (!k.template_langs.includes(l)) say("config/nod.json", `csat.template_langs "${l}" is not in kipps.template_langs`);
  for (const t of c.nod.csat.in_chat.skip_types) if (!(t in c.escalation.types)) say("config/nod.json", `csat.in_chat.skip_types "${t}" is no request type`);
  for (const l of c.nod.fix_check.template_langs) if (!k.template_langs.includes(l)) say("config/nod.json", `fix_check.template_langs "${l}" is not in kipps.template_langs`);
  if (!c.nod.fix_check.template_langs.includes(k.template_lang_fallback)) say("config/nod.json", `fix_check.template_langs has no template for the fallback "${k.template_lang_fallback}"`);
  const offers = new Set(Object.values(c.escalation.types).flatMap((t) => t.offers));
  for (const o of c.nod.fix_check.on_offers) if (!offers.has(o)) say("config/nod.json", `fix_check.on_offers "${o}" is no request type's offer`);
  for (const o of Object.keys(c.escalation.offer_needs)) if (!offers.has(o)) say("config/escalation.json", `offer_needs "${o}" is no request type's offer`);
  for (const l of k.draft_langs) if (k.template_langs.includes(l)) say("config/nod.json", `kipps.draft_langs "${l}" is also in template_langs`);
  // The guest notice carries the request id only; the update itself is read through check_status (D44).
  for (const [lang, l] of Object.entries(c.lang))
    if ((l.template.guest_update.match(/\{\{\d+\}\}/g) ?? []).join() !== "{{1}}") say(`config/lang/${lang}.json`, "template.guest_update must use {{1}} (the request id) and nothing else");

  const b = c.budget;
  const planned = Object.values(b.allocations).reduce((a, n) => a + n, 0) + b.judge_reserve;
  if (planned > b.starting_credits) say("config/budget.json", `allocations plus reserve (${planned}) exceed starting credits (${b.starting_credits})`);
  // A reserve under 300 is allowed only once the voice number's price was read (D95, menindih PRD §5.8).
  if (b.judge_reserve < 300 && b.voice_number_credits_per_month === undefined)
    say("config/budget.json", "judge_reserve under 300 needs voice_number_credits_per_month (the price read on the dashboard)");

  // A judge's request must not run out before the steps that come first on its clock (src/escalation/sla.ts stepDueAt).
  const { judge, sla, fast_clock } = c.nod;
  const before = Math.max(0, ...sla.ladder.filter((s) => s.action !== "expire").map((s) => s.at_min));
  if (before * (judge.fast_clock ? fast_clock.real_ms_per_minute : 60_000) >= judge.expire_real_min * 60_000)
    say("config/nod.json", `judge.expire_real_min ${judge.expire_real_min} ends a judge's request before the ladder step at minute ${before}`);

  const [base, ...others] = Object.entries(c.lang);
  if (base) {
    const ref = new Map(leaves(base[1]));
    for (const [lang, l] of others) {
      const mine = new Map(leaves(l));
      for (const key of ref.keys()) if (!mine.has(key)) say(`config/lang/${lang}.json`, `missing ${key}`);
      for (const [key, value] of mine) {
        if (!ref.has(key)) say(`config/lang/${lang}.json`, `extra key ${key} not in ${base[0]}.json`);
        else if (placeholders(value) !== placeholders(ref.get(key)!)) say(`config/lang/${lang}.json`, `${key} placeholders differ from ${base[0]}.json`);
      }
    }
  }
  return problems;
}
