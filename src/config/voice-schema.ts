import { z } from "zod";
import { key } from "./atoms";

// Kipps Voice Agent config (G-v, J9, JG11): the ladder's voice_call step phones the duty manager. The published Kipps API schema
// lists no outbound-call path (read 17 Dec 2026, evidence/spikes/S10-voice-routes.json), so three routes are kept side by side
// and `route` picks one. Each route is a path and a JSON body template; nothing about a route lives in code.

const id = z.string().regex(/^[a-z][a-z0-9_]*$/, "snake_case id");

/** The words a path or body template may hold. Any of them that is empty when a call is due = the route is not configured. */
export const VOICE_TOKENS = ["voicebot", "campaign", "to", "manager", "room", "ref", "script"] as const;
export type VoiceToken = (typeof VOICE_TOKENS)[number];

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
const json: z.ZodType<Json> = z.lazy(() => z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(json), z.record(key, json)]));

const tokensIn = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
const known = (text: string) => tokensIn(text).every((t) => (VOICE_TOKENS as readonly string[]).includes(t));

const route = z.object({
  /** An API path; {campaign} may stand for the workflow id. */
  path: z.string().regex(/^\/[a-z0-9/_{}-]*$/, "a path like /speech/phone-call/").refine(known, "unknown {word} in the path"),
  /** Where the path and body shape come from, said plainly (it is not invented here). */
  source: z.string().min(1),
  /** The request body. A string value may hold {voicebot} {campaign} {to} {manager} {room} {ref} {script}. */
  body: z.record(key, json).refine((b) => known(JSON.stringify(b)), "unknown {word} in the body"),
});

export const voiceSchema = z
  .object({
    /** Which of `routes` the ladder uses. */
    route: id,
    routes: z.record(id, route),
    /** The Kipps voice agent that places the call ({voicebot}); empty = no voice agent yet. */
    voicebot_id: z.string(),
    /** The Kipps workflow ({campaign}) whose webhook trigger places the call; empty = no workflow yet. */
    campaign_id: z.string(),
    /** The config/budget.json guard use the call counts against. */
    credit_use: id,
    /** Room name with {id} (the escalation id), so the call can be matched to its request. */
    room: z.string().regex(/\{id\}/, "a room name with {id}"),
    /** What the voice agent reads: the card's slots ({need} … {suggested}) and {manager}; no link on a call. */
    script: z.string().min(1),
    /** Words the manager may say on the call → the decision recorded (approved, declined, taken_over). */
    decisions: z.record(id, z.enum(["approved", "declined", "taken_over"])),
    /** What the voice agent says back after voice_decision ({decision} = the word the manager said). */
    replies: z.object({ recorded: z.string().min(1), ask_again: z.string().min(1), closed: z.string().min(1) }),
  })
  .refine((v) => v.route in v.routes, { message: "route must name one of routes", path: ["route"] });

export type VoiceConfig = z.infer<typeof voiceSchema>;

/** Tokens a route uses in its path and body, in order of first use. */
export const routeTokens = (r: VoiceConfig["routes"][string]) => [...new Set(tokensIn(r.path + JSON.stringify(r.body)))] as VoiceToken[];
