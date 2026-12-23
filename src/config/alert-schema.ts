import { z } from "zod";

// The two messages the server sends through the webhook of a Kipps workflow. `alert` (T4, D138) goes to the duty manager: the
// workflow's WhatsApp Notification step writes from Kipps' own number (kipps/flows/nod-manager-alert.json). `guest_notice`
// (D152) goes to the guest whose request was decided; its workflow needs a WhatsApp template step, because the notification
// step only writes to a fixed list. When, how often, during which hours and with which words is data here.

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "time as HH:MM");

/** The words an alert may hold. {what} is the kind of request and the agent's English line, never the guest's own words. */
export const ALERT_TOKENS = ["room", "what", "ref"] as const;
export type AlertToken = (typeof ALERT_TOKENS)[number];
/** The words a guest notice may hold. {outcome} is one of approved, changed, declined, taken over. */
export const NOTICE_TOKENS = ["room", "ref", "outcome"] as const;
export type NoticeToken = (typeof NOTICE_TOKENS)[number];

/** Contact fields the workflow's message reads, each with the {words} allowed for it. */
const fieldsWith = (tokens: readonly string[]) =>
  z.record(
    z.string().regex(/^[a-z][a-z0-9_]*$/, "snake_case id"),
    z
      .string()
      .min(1)
      .refine((v) => [...v.matchAll(/\{(\w+)\}/g)].every((m) => tokens.includes(m[1])), "unknown {word} in the field"),
  );

const hook = {
  enabled: z.boolean(),
  /** The Kipps workflow whose webhook sends the message; empty = no workflow yet, which needs enabled false. */
  campaign_id: z.string(),
  path: z.string().regex(/^\/[a-z0-9/_-]*\{campaign\}[a-z0-9/_-]*$/, "a path with {campaign}"),
  /** Messages tried in any 24 hours, over all requests. */
  max_per_day: z.number().int().positive(),
  /** None is sent outside these hours: Kipps keeps the manager's notices until morning, and a guest may be asleep. */
  hours: z.object({ from: hhmm, to: hhmm, timezone: z.string().min(1) }).refine((h) => h.from < h.to, "from must be before to"),
  /** The config/budget.json guard use a message counts against. */
  credit_use: z.string().regex(/^[a-z][a-z0-9_]*$/, "snake_case id"),
};
const named = (a: { enabled: boolean; campaign_id: string }) => !a.enabled || a.campaign_id !== "";
const NAMED = { message: "enabled needs campaign_id", path: ["campaign_id"] };

export const alertSchema = z
  .object({
    ...hook,
    /** Minutes after the card is sent, in order. One alert each, and none once the request is decided or has run out. */
    at_min: z.array(z.number().int().min(0)).min(1).max(5).refine((a) => a.every((m, i) => i === 0 || m > a[i - 1]), "minutes in rising order"),
    /** An alert the server could not send in time (it was down) is dropped this many minutes after it was due. */
    late_max_min: z.number().int().positive(),
    poll_ms: z.number().int().min(1000),
    /** Longest English line taken into {what}. */
    ask_chars: z.number().int().min(20).max(200),
    fields: fieldsWith(ALERT_TOKENS),
  })
  .refine(named, NAMED);

export const guestNoticeSchema = z
  .object({
    ...hook,
    /** Also for a judge's request. The judge reads the decision on the page, so this is for a test only. */
    include_judge: z.boolean(),
    fields: fieldsWith(NOTICE_TOKENS),
  })
  .refine(named, NAMED);

export type HookConfig = { [K in keyof typeof hook]: z.infer<(typeof hook)[K]> };
