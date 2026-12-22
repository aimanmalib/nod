import { z } from "zod";

// The duty manager's alert (T4, D138): the server calls the webhook of a Kipps workflow, and that workflow's WhatsApp
// Notification step writes to the manager from Kipps' own number. When, how often, during which hours and with which words is
// data here; the workflow itself is kept in kipps/flows/nod-manager-alert.json.

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "time as HH:MM");

/** The words a field may hold. {what} is the kind of request and the agent's English line, never the guest's own words. */
export const ALERT_TOKENS = ["room", "what", "ref"] as const;
export type AlertToken = (typeof ALERT_TOKENS)[number];

const field = z
  .string()
  .min(1)
  .refine((v) => [...v.matchAll(/\{(\w+)\}/g)].every((m) => (ALERT_TOKENS as readonly string[]).includes(m[1])), "unknown {word} in the field");

export const alertSchema = z
  .object({
    enabled: z.boolean(),
    /** The Kipps workflow whose webhook sends the alert; empty = no workflow yet, which needs enabled false. */
    campaign_id: z.string(),
    path: z.string().regex(/^\/[a-z0-9/_-]*\{campaign\}[a-z0-9/_-]*$/, "a path with {campaign}"),
    /** Minutes after the card is sent, in order. One alert each, and none once the request is decided or has run out. */
    at_min: z.array(z.number().int().min(0)).min(1).max(5).refine((a) => a.every((m, i) => i === 0 || m > a[i - 1]), "minutes in rising order"),
    /** An alert the server could not send in time (it was down) is dropped this many minutes after it was due. */
    late_max_min: z.number().int().positive(),
    /** Alerts tried in any 24 hours, over all requests. */
    max_per_day: z.number().int().positive(),
    /** Kipps delivers these notices only within these hours and keeps later ones until morning, so none is sent outside them. */
    hours: z.object({ from: hhmm, to: hhmm, timezone: z.string().min(1) }).refine((h) => h.from < h.to, "from must be before to"),
    poll_ms: z.number().int().min(1000),
    /** The config/budget.json guard use an alert counts against. */
    credit_use: z.string().regex(/^[a-z][a-z0-9_]*$/, "snake_case id"),
    /** Longest English line taken into {what}. */
    ask_chars: z.number().int().min(20).max(200),
    /** Contact fields the workflow's message reads, each with {room}, {what} or {ref}. */
    fields: z.record(z.string().regex(/^[a-z][a-z0-9_]*$/, "snake_case id"), field),
  })
  .refine((a) => !a.enabled || a.campaign_id !== "", { message: "an enabled alert needs campaign_id", path: ["campaign_id"] });
