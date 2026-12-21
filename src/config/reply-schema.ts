import { z } from "zod";

// decide_request (Q3, D100): the duty manager decides by replying «approve 4821» in the bot's own chat. The code length, the
// wrong-code limit, the words the agent may pass and every sentence the manager reads are data here, not in the code.

const outcome = z.enum(["approved", "changed", "declined"]);

export const decideReplySchema = z.object({
  /** Digits of the code printed on the card. 4 = 10 000 codes, so wrong_max is what keeps guessing out. */
  code_digits: z.number().int().min(4).max(8),
  /** Wrong codes per request before it is locked (OWASP: a short one-time code needs an attempt limit). */
  wrong_max: z.number().int().min(1).max(20),
  /** The word the agent passes as `choice` → the decision it makes. */
  choices: z.record(z.string().regex(/^[a-z_]+$/), outcome),
  /** Added after the decision link in the judge-mode reply: "" = nothing (D114), else a text with {code}. */
  code_line: z.union([z.literal(""), z.string().includes("{code}")]),
  replies: z.object({
    /** {decision} {need} {room} */
    recorded: z.string().includes("{decision}"),
    wrong_code: z.string().min(1),
    locked: z.string().min(1),
    expired: z.string().min(1),
    closed: z.string().min(1),
    ambiguous: z.string().min(1),
    /** {code} {offers} */
    pick_offer: z.string().includes("{offers}"),
    not_open: z.string().min(1),
    not_possible: z.string().min(1),
  }),
});
