import { activeProperty, settings } from "@/src/config/load";
import { possibleOffers } from "./offers";
import { parsers, rules } from "./rules";
import type { Decision, Facts, Fields, Hint, Load, PolicyConfig, Priority, Request } from "./types";

// The deterministic policy engine (D-N03). Same request, facts and config in, same decision out.
// Order of the gates: rate limits (busy, 429), completeness (needs_info), duplicates, then the rule for the type.

/** Types that always reach a person, even when the desk is over its rate limits. */
const NEVER_BUSY = new Set(["safety", "human_request"]);

export function policyConfig(env?: string): PolicyConfig {
  const { file, property } = activeProperty(env);
  return { propertyFile: file, property, escalation: settings.escalation, rateLimits: settings.nod.rate_limits };
}

const present = (v: Fields[string]) => v !== undefined && v !== null && String(v).trim() !== "";

/** Required fields that are absent, blank, or do not parse (a time that is not HH:MM, an amount that is not a number). */
export function missingFields(req: Request, cfg: PolicyConfig): string[] {
  return cfg.escalation.types[req.type].required.filter((name) => {
    const v = req.fields[name];
    if (!present(v)) return true;
    const ok = parsers[name];
    return ok ? !ok(v) : false;
  });
}

/** What makes two requests "the same": the type plus the booking, or the place for a safety report, or the guest for a request
 *  for a person (two guests use the same words, D132), or the reason. */
export function dedupeKey(req: Request): string {
  const f = req.fields;
  const guest = req.type === "human_request" ? req.sender : undefined;
  const who = [f.booking_code, f.location, guest, f.reason, f.question_en].find(present);
  return `${req.type}:${String(who ?? "").trim().toLowerCase()}`;
}

export function priorityOf(req: Request, cfg: PolicyConfig): Priority {
  const t = cfg.escalation.types[req.type];
  const raised = t.raise && t.raise.in.includes(String(req.fields[t.raise.field] ?? "").trim());
  return (raised ? t.raise!.to : t.priority) as Priority;
}

/** The rate limits alone: which one is reached, or null. */
export function overLimit(load: Load, cfg: PolicyConfig): Extract<Decision, { kind: "busy" }> | null {
  const limits = cfg.rateLimits;
  if (load.functions_last_hour >= limits.functions_per_hour) return { kind: "busy", status: 429, scope: "global", hint: "busy" };
  if (load.booking_last_hour >= limits.request_action_per_booking_per_hour) return { kind: "busy", status: 429, scope: "booking", hint: "busy" };
  return null;
}

export function decide(req: Request, facts: Facts, load: Load, cfg: PolicyConfig = policyConfig()): Decision {
  const busy = NEVER_BUSY.has(req.type) ? null : overLimit(load, cfg);
  if (busy) return busy;

  const missing = missingFields(req, cfg);
  if (missing.length) return { kind: "needs_info", type: req.type, missing, hint: "needs_info" };

  const key = dedupeKey(req);
  const same = facts.open?.find((o) => o.key === key);
  if (same) return { kind: "duplicate", type: req.type, of: same.id, hint: "duplicate" };

  const t = cfg.escalation.types[req.type];
  const v = rules[req.type](req.fields, facts, cfg.property);
  const ruled = {
    type: req.type,
    reason: v.reason,
    priority: priorityOf(req, cfg),
    clause: {
      file: cfg.propertyFile,
      clause: `clauses.${req.type}`,
      text: cfg.property.clauses[req.type] ?? "",
      ...(v.threshold ? { threshold: v.threshold } : {}),
    },
  };
  if (v.kind === "auto") return { ...ruled, kind: "auto", hint: "auto_done", ...(v.detail ? { detail: v.detail } : {}) };
  if (v.kind === "refuse") return { ...ruled, kind: "refuse", hint: "refused", ...(v.detail ? { detail: v.detail } : {}) };

  const human = t.assign_human_now === true;
  const hint: Hint = req.type === "safety" ? "safety" : human ? "handover" : "sent_to_manager";
  const suggest = v.suggest && t.offers.includes(v.suggest) ? v.suggest : undefined;
  return { ...ruled, kind: "manager", hint, offers: possibleOffers(t.offers, req.fields, cfg), assign_human_now: human, ...(suggest ? { suggest } : {}) };
}
