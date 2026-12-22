import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ConfigError, activeProperty, parseConfig, rawConfig, settings } from "@/src/config/load";
import { escalationTypes } from "@/src/config/schema";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";

// Each test breaks one copy of the real config and expects the loader to refuse it. The real files are
// never edited, and no test pins a value the owner may change (prices, minutes, texts); only shapes and rules.

const broken = (edit: (raw: ReturnType<typeof rawConfig>) => void) => {
  const raw = structuredClone(rawConfig());
  edit(raw as never);
  return () => parseConfig(raw);
};
const problems = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof ConfigError) return e.problems.join("\n");
    throw e;
  }
  return "";
};
type Obj = Record<string, any>;

describe("config/ as shipped", () => {
  it("every file is valid and consistent", () => {
    expect(() => parseConfig(rawConfig())).not.toThrow();
  });

  it("every escalation type has required fields, or hands the guest to a person at once, and a priority", () => {
    for (const type of escalationTypes) {
      const t = settings.escalation.types[type];
      if (t.required.length === 0) expect(t.assign_human_now, type).toBe(true);
      expect(settings.escalation.priorities, type).toContain(t.priority);
    }
  });

  it("the judge reserve is at least 200 credits, and under 300 only with a voice number price read into evidence", () => {
    const b = settings.budget;
    expect(b.judge_reserve).toBeGreaterThanOrEqual(200);
    if (b.judge_reserve < 300) {
      const read = JSON.parse(readFileSync("evidence/spikes/S8-price.json", "utf8"));
      expect(read.monthly_credits).toBe(b.voice_number_credits_per_month);
      expect(read.balance_credits - read.monthly_credits).toBeGreaterThanOrEqual(250);
    }
  });

  it("with no voice number bought, the judge reserve is the full 300 and no number's price is set aside (D129)", () => {
    const { outcome, monthly_credits } = JSON.parse(readFileSync("evidence/spikes/S8-price.json", "utf8"));
    expect(outcome.balance_after_purchase).toBeCloseTo(outcome.balance_credits - monthly_credits, 2);
    if (outcome.bought) return;
    expect(settings.budget.judge_reserve).toBeGreaterThanOrEqual(300);
    expect(settings.budget.voice_number_credits_per_month).toBeUndefined();
    const limits = readFileSync("docs/LIMITS.md", "utf8").replace(/\s+/g, " ");
    for (const n of [`${monthly_credits} platform credits a month`, outcome.balance_credits.toFixed(2), outcome.balance_after_purchase.toFixed(2)])
      expect(limits).toContain(n);
  });

  it("the active property is enabled and every policy type has a clause", () => {
    const { property } = activeProperty(undefined);
    expect(property.enabled).toBe(true);
    for (const type of escalationTypes) expect(property.clauses[type], type).toBeTruthy();
  });

  it("NOD_PROPERTY picks another property; an unknown one falls back", () => {
    expect(activeProperty("melaka").id).toBe("melaka");
    expect(activeProperty("nowhere").id).toBe(settings.nod.property);
  });

  it("every offer and decline reason has a manager label in English and Malay", () => {
    const ids = Object.values(settings.escalation.types).flatMap((t) => [
      ...t.offers.map((o) => ["offers", o]),
      ...t.decline_reasons.map((r) => ["declineReasons", r]),
    ]);
    for (const dict of [en, ms] as Obj[]) for (const [group, id] of ids) expect(dict.settings?.[group]?.[id], `${group}.${id}`).toBeTruthy();
  });
});

describe("the loader refuses broken config", () => {
  it("a missing required-field list", () => {
    const p = problems(broken((r: Obj) => delete r.escalation.types.late_checkout.required));
    expect(p).toMatch(/escalation\.json: types\.late_checkout\.required/);
  });

  it("a type with no required fields that does not hand the guest to a person", () => {
    const p = problems(broken((r: Obj) => (r.escalation.types.late_checkout.required = [])));
    expect(p).toMatch(/types\.late_checkout\.required/);
  });

  it("an escalation type that is missing", () => {
    expect(problems(broken((r: Obj) => delete r.escalation.types.refund))).toMatch(/types\.refund/);
  });

  it("a priority outside P0–P3", () => {
    expect(problems(broken((r: Obj) => (r.escalation.types.pickup.priority = "P9")))).toMatch(/pickup\.priority/);
  });

  it("a judge reserve below 200", () => {
    expect(problems(broken((r: Obj) => (r.budget.judge_reserve = 199)))).toMatch(/judge_reserve/);
  });

  it("a judge reserve below 300 without the voice number's price", () => {
    expect(problems(broken((r: Obj) => ((r.budget.judge_reserve = 299), delete r.budget.voice_number_credits_per_month)))).toMatch(/voice_number_credits_per_month/);
  });

  it("allocations that spend the reserve", () => {
    expect(problems(broken((r: Obj) => (r.budget.allocations.development += r.budget.starting_credits)))).toMatch(/exceed starting credits/);
  });

  it("an SLA ladder out of time order", () => {
    expect(problems(broken((r: Obj) => r.nod.sla.ladder.reverse()))).toMatch(/time order/);
  });

  it("a time that is not HH:MM", () => {
    const p = problems(broken((r: Obj) => (r.properties.udaipur.thresholds.pickup.window.to = "11 pm")));
    expect(p).toMatch(/property\.udaipur\.json: thresholds\.pickup\.window\.to/);
  });

  it("a room of an unknown type", () => {
    expect(problems(broken((r: Obj) => (r.properties.udaipur.rooms[0].type = "penthouse")))).toMatch(/unknown type "penthouse"/);
  });

  it("a property not marked fictional", () => {
    expect(problems(broken((r: Obj) => (r.properties.udaipur.fictional = false)))).toMatch(/fictional/);
  });

  it("a guest language missing a key or changing a placeholder", () => {
    expect(problems(broken((r: Obj) => delete r.lang.hi.hint.busy))).toMatch(/lang\/hi\.json: hint\.busy/);
    const p = problems(broken((r: Obj) => (r.lang.ms.hint.sent_to_manager = "Saya sudah bertanya kepada pengurus.")));
    expect(p).toMatch(/hint\.sent_to_manager placeholders differ/);
  });

  it("an offer with no guest text", () => {
    expect(problems(broken((r: Obj) => delete r.lang.en.offer.upgrade_free))).toMatch(/offer\.upgrade_free \(used by room_move\)/);
  });

  it("a card body that drops a slot, or promises a link life the config does not give", () => {
    expect(problems(broken((r: Obj) => (r.nod.card.body = r.nod.card.body.replace(" {{8}}", ""))))).toMatch(/eight slots/);
    expect(problems(broken((r: Obj) => (r.nod.links.ttl_min = r.nod.links.ttl_min + 60)))).toMatch(/card\.body says the link is valid/);
  });

  it("a default property that does not exist", () => {
    expect(problems(broken((r: Obj) => (r.nod.property = "goa")))).toMatch(/property "goa"/);
  });
});
