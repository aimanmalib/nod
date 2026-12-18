import { z } from "zod";

// The server-side fallback for a missed function call (J20, D51): Nod reads the WhatsApp conversations in Kipps and opens a
// human_request when a guest message got no function call and the agent's reply shows it did not act. The word lists are data:
// a reply is matched by lower-case substring, no model and no translation (D-N3, D-N10).

const words = z.array(z.string().min(2).transform((s) => s.toLowerCase())).min(1);

export const watchSchema = z.object({
  /** Off = no reads, no escalations. */
  enabled: z.boolean(),
  /** Conversation list (GET). Kipps returns the last 10 messages of every conversation (measured 18 Dec 2026). */
  path: z.string().regex(/^\/[a-z0-9/_-]*$/, "a path like /integrations/whatsapp-conversation-by-number/"),
  poll_s: z.number().int().min(15).max(3600),
  /** A guest message is judged only after this many seconds, so the agent and its function call have time to land. */
  settle_s: z.number().int().min(10).max(1800),
  /** Older guest messages are never judged (a restart does not escalate yesterday's chat). */
  max_age_min: z.number().int().min(1).max(1440),
  max_pages: z.number().int().min(1).max(10),
  /** A call to any of these between the guest message and the next one = the agent acted. */
  acted_fns: z.array(z.string().regex(/^[a-z_]+$/)).min(1),
  /** An agent reply with one of these, and no call = it failed ("trouble", "try again"). */
  error_reply: words,
  /** An agent reply with one of these, and no request_action = it promised a person without asking one. */
  promise_reply: words,
  /** request_action's `reason` for the opened human_request. */
  reason: z.string().regex(/^[a-z_]+$/),
  /** The card's «Ask» slot: {text} = the guest's words as sent (not translated). */
  ask_en: z.string().includes("{text}"),
  /** The card's «Tried» slot: {why} = one of `why`. */
  tried: z.string().includes("{why}"),
  why: z.object({ no_reply: z.string().min(1), error_reply: z.string().min(1), promise_reply: z.string().min(1) }),
  /** The card's «Room» slot when the sender has no stay Nod knows. */
  unknown_room: z.string().min(1),
});

export type WatchConfig = z.infer<typeof watchSchema>;
