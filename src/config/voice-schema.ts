import { z } from "zod";
import { key } from "./atoms";

// Kipps Voice Agent config (G-v, J9, JG11): the ladder's voice_call step phones the duty manager. The published Kipps API schema
// lists no outbound-call path (read 17 Dec 2026, evidence/spikes/S10-voice-routes.json), so three routes are kept side by side
// and `route` picks one. Each route is a path and a JSON body template; nothing about a route lives in code. `route` may also be
// "web_call" (F3c): the request waits at the voice step, the server calls nobody, and the manager talks to the voice agent in
// the browser from the Kipps dashboard.

/** The value of `route` that places no call. It has no path or body, so it is never a key of `routes`. */
export const WEB_CALL = "web_call";

const id = z.string().regex(/^[a-z][a-z0-9_]*$/, "snake_case id");

/** The words a path or body template may hold. Any of them that is empty when a call is due = the route is not configured. */
export const VOICE_TOKENS = ["voicebot", "campaign", "to", "manager", "room", "ref", "script"] as const;
export type VoiceToken = (typeof VOICE_TOKENS)[number];

/** The words an embed value may hold. A value that comes out empty is left out of the frame's address. */
export const EMBED_TOKENS = ["voicebot", "room", "ask", "call", "desk"] as const;
export type EmbedToken = (typeof EMBED_TOKENS)[number];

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

const embedText = z
  .string()
  .min(1)
  .refine((v) => tokensIn(v).every((t) => (EMBED_TOKENS as readonly string[]).includes(t)), "unknown {word} in the embed");

/** «Take the call» on the decision page (T5, D142): Kipps' own web frame of the voice agent, opened by the manager. */
const embedSchema = z.object({
  /** Off = no button; `voice_decision` then goes by the ladder's voice step alone. */
  enabled: z.boolean(),
  /** The frame's address as Kipps' Web Integration page gives it, with {voicebot}. */
  url: embedText.refine((v) => v.startsWith("https://"), "an https address"),
  /** Values passed in the address; the voice agent reads them as {{name}}. {call} is this call's one-time code. */
  params: z.record(id, embedText).refine((p) => Object.values(p).some((v) => v.includes("{call}")), "one value must carry {call}"),
  /** Longest English line read out as the request. */
  ask_chars: z.number().int().min(20).max(200),
  /** Minutes after the button is pressed during which a spoken decision counts. */
  on_call_min: z.number().int().min(1).max(15),
  /** Calls started in any 24 hours, and in all: the wallet has no API, so the credit limit is a count. */
  max_per_day: z.number().int().positive(),
  max_total: z.number().int().positive(),
  /** How often the page looks for the decision during a call, and how long the frame stays afterwards to finish speaking. */
  poll_ms: z.number().int().min(1000),
  linger_ms: z.number().int().min(0),
  height_px: z.number().int().min(200).max(900),
});

export const voiceSchema = z
  .object({
    /** Which of `routes` the ladder uses, or "web_call": no call is placed, the browser test in Kipps answers. */
    route: id,
    routes: z.record(id, route),
    /** The Kipps voice agent that places the call ({voicebot}); empty = no voice agent yet. */
    voicebot_id: z.string(),
    /** The Kipps workflow ({campaign}) whose webhook trigger places the call; empty = no workflow yet. */
    campaign_id: z.string(),
    /** The config/budget.json guard use the call counts against. */
    credit_use: id,
    embed: embedSchema,
    /** Room name with {id} (the escalation id), so the call can be matched to its request. */
    room: z.string().regex(/\{id\}/, "a room name with {id}"),
    /** What the voice agent reads: the card's slots ({need} … {suggested}) and {manager}; no link on a call. */
    script: z.string().min(1),
    /** Words the manager may say on the call → the decision recorded (approved, declined, taken_over). */
    decisions: z.record(id, z.enum(["approved", "declined", "taken_over"])),
    /**
     * What the voice agent says back after voice_decision ({decision} = the word the manager said). The last two answer a
     * decision sent without an id: no request is at the voice step, or more than one is ({n}).
     */
    replies: z.object({
      recorded: z.string().min(1),
      ask_again: z.string().min(1),
      closed: z.string().min(1),
      none_waiting: z.string().min(1),
      several_waiting: z.string().min(1),
      /** The page's calls are on and this one named no request. */
      no_request: z.string().min(1),
    }),
  })
  .refine((v) => v.route === WEB_CALL || v.route in v.routes, { message: `route must name one of routes or be "${WEB_CALL}"`, path: ["route"] })
  .refine((v) => !v.embed.enabled || (v.route === WEB_CALL && v.voicebot_id !== ""), { message: `the embed needs route "${WEB_CALL}" and voicebot_id`, path: ["embed"] })
  .refine((v) => !(WEB_CALL in v.routes), { message: `"${WEB_CALL}" places no call, so it cannot have a path and body`, path: ["routes"] });

export type VoiceConfig = z.infer<typeof voiceSchema>;

/** Tokens a route uses in its path and body, in order of first use. */
export const routeTokens = (r: VoiceConfig["routes"][string]) => [...new Set(tokensIn(r.path + JSON.stringify(r.body)))] as VoiceToken[];
