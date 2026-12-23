import { z } from "zod";
import { alertSchema, guestNoticeSchema } from "./alert-schema";
import { apiPath } from "./atoms";
import { contactsSchema } from "./contacts-schema";
import { decideReplySchema } from "./reply-schema";
import { voiceSchema } from "./voice-schema";
import { watchSchema } from "./watch-schema";

// Shapes of the files in config/. The loader (./load.ts) parses every file with these and then runs the
// cross-file checks in ./checks.ts, so a broken value stops the build instead of reaching a guest.

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "time as HH:MM");
const id = z.string().regex(/^[a-z][a-z0-9_]*$/, "snake_case id");
const positive = z.number().positive();
const minutes = z.number().int().positive();

export const priority = z.enum(["P0", "P1", "P2", "P3"]);
export const ladderAction = z.enum(["remind_primary", "notify_backup", "update_guest", "voice_call", "expire"]);
export const expireOutcome = z.enum([
  "decline_with_luggage_hold",
  "same_type_if_free",
  "stay_open_until_office_hours",
  "stay_open_with_person",
  "decline",
]);

const ladder = z
  .array(z.object({ at_min: minutes, action: ladderAction }))
  .min(1)
  .refine((steps) => steps.every((s, i) => i === 0 || steps[i - 1].at_min <= s.at_min), "ladder steps must be in time order");


export const nodSchema = z.object({
  property: id,
  sla: z.object({
    ladder,
    ladder_p0: ladder,
    office_hours: z.object({ from: hhmm, to: hhmm, timezone: z.string().min(1) }),
    /** How often the in-process timer looks for due ladder steps (D-N09). */
    tick_ms: z.number().int().min(100).max(30_000),
    /** The voice-call step (G-v) runs only when this is on; otherwise it is logged as skipped. */
    voice_enabled: z.boolean(),
    /** Who sends what a fired ladder step says (D-N16): this server, or an n8n flow that reads /api/followup/due. */
    runner: z.enum(["server", "n8n"]),
  }),
  /** The n8n hand-off (D-N16): how many due steps one /api/followup/due read returns. */
  followup: z.object({ due_limit: z.number().int().min(1).max(500) }),
  links: z.object({ ttl_min: minutes, path: z.string().regex(/^\/[a-z]+\/$/, "a path like /d/") }),
  card: z.object({
    /** The template the server sends: full_template or short.template, whichever Meta approved first (KJ11). */
    template: id,
    /** The eight-slot card ({{8}} = the link in the body). */
    full_template: id,
    /** false: the eight-slot card stays a draft file, never submitted (Meta refuses its params-to-words ratio, D44). */
    full_submittable: z.boolean(),
    body: z.string().min(1),
    max_words: z.number().int().positive(),
    no_suggestion: z.string().min(1),
    /** The guest slot of a safety or "a person, please" card when the guest gave no booking: these never wait for a name. */
    unknown_guest: z.string().min(1),
    // A request handed to a person at once (safety, a request for a person) is never held back to ask for the room (X3a).
    unknown_room: z.string().min(1),
    /** G-p: the same card with quick-reply buttons (Meta allows up to 3, each ≤ 20 characters). */
    button_template: id,
    buttons: z.array(z.string().min(1).max(20)).min(1).max(3),
    /** Example values Meta asks for when a template is submitted ({{1}}…{{8}}); fiction, no phone numbers. */
    sample: z.array(z.string().min(1)).length(8),
    /** The short card: at most five body slots; the link in the body (a slot named link) or, with `button`, in a dynamic URL button (KJ11, D44). */
    short: z.object({
      template: id,
      body: z.string().min(1),
      slots: z.array(z.enum(["need", "guest", "room", "ask", "tried", "policy", "suggested", "link"])).min(1).max(5),
      button: z.optional(z.object({ text: z.string().min(1).max(20), url: z.string().regex(/^https:\/\/[^{}\s]+\{\{1\}\}$/, "an https URL ending in {{1}}"), sample: z.string().min(1) })),
    }),
  }),
  board: z.object({
    poll_ms: z.number().int().min(500),
    /** Requests read per refresh, newest first; each lane then shows at most lane_max. */
    scan_max: z.number().int().positive(),
    lane_max: z.number().int().positive(),
    events_max: z.number().int().positive(),
    /** Longest English ask shown on a public card. */
    ask_chars: z.number().int().min(20),
    /**
     * Requests last changed before this time are earlier test runs: the lanes leave them out and a closed «earlier test runs»
     * group lists them (Z9, D93). Nothing is deleted and the KPIs still count them. null = no archive.
     */
    archive_before: z.string().datetime({ offset: true }).nullable().default(null),
    /**
     * A judge-mode request that ended with no answer joins the same group this many minutes later (T12, D144). A guest's own
     * unanswered request never does: it stays on the desk. null = judge-mode requests stay in the lanes too.
     */
    judge_unanswered_after_min: z.number().int().positive().nullable().default(null),
  }),
  fast_clock: z.object({ real_ms_per_minute: z.number().int().positive() }),
  rate_limits: z.object({
    request_action_per_booking_per_hour: z.number().int().positive(),
    functions_per_hour: z.number().int().positive(),
  }),
  functions: z.object({ p95_ms: positive }),
  kipps: z.object({
    send_template_attempts: z.number().int().min(1).max(5),
    /** A Kipps call that takes longer is abandoned and counts as a failed attempt. */
    timeout_ms: z.number().int().min(500).max(30_000),
    /** The API host measured in S0; KIPPS_BASE_URL (runtime env) overrides it. */
    base_url: z.string().url(),
    /** Paths under the base URL. Measured in S0 / S3; changing an endpoint is an edit here. */
    paths: z.object({ send_template: apiPath, credential_test: apiPath, wallet: apiPath, agents: apiPath, templates: apiPath }),
    /** Auth styles tried in order until one is accepted (S0): header templates with {key} and {org} from the env. */
    auth: z.array(z.object({ name: id, headers: z.record(z.string().min(1), z.string().min(1)) })).min(1),
    /** Template name for guest updates; {lang} is one of template_langs, else the fallback (D-N04, D-N14). */
    guest_template: z.string().regex(/^[a-z0-9_]*\{lang\}[a-z0-9_]*$/, "a template name with {lang}"),
    template_langs: z.array(z.string().min(2)).min(1),
    /** Languages whose template files are kept in kipps/templates but not submitted (the Kipps form offers English + Hindi). */
    draft_langs: z.array(z.string().min(2)),
    template_lang_fallback: z.string().min(2),
    template_category: z.enum(["UTILITY"]),
    /** The request reference used as {{1}} in template examples. */
    template_sample_ref: z.string().min(1),
    /** Built-in agent functions the dashboard must hold (kipps/APPLY.md step 6), found by function-name pattern (npm run kipps:status). */
    built_in: z.array(z.object({ label: z.string().min(1), pattern: z.string().min(1) })).min(1),
    /** Where the platform's sender number may sit in a function request (D53, src/kipps/session.ts). */
    session_phone: z.object({
      key_pattern: z.string().min(1).refine((p) => { try { new RegExp(p); return true; } catch { return false; } }, "a valid regular expression"),
      digits_min: z.number().int().min(6).max(15),
      digits_max: z.number().int().min(6).max(15),
      keys_max: z.number().int().min(1).max(100),
    }),
    /** Kipps Contacts (D-N15, D-N17, D32): ./contacts-schema.ts. */
    contacts: contactsSchema,
    /** Kipps Voice Agent call to the duty manager (G-v, J9, JG11): ./voice-schema.ts. */
    voice: voiceSchema,
    /** The alert to the duty manager through a Kipps workflow (T4, D138): ./alert-schema.ts. */
    alert: alertSchema,
    /** The notice to a guest whose request was decided, through a second workflow (D152); off. */
    guest_notice: guestNoticeSchema,
  }),
  learn: z.object({ jaccard_min: z.number().gt(0).max(1), stopwords: z.array(z.string().min(1)) }),
  judge: z.object({
    code_prefix: z.string().min(1),
    last_name: z.string().min(1),
    room: z.string().min(1),
    nights: z.number().int().positive(),
    seeded_issue: id,
    fast_clock: z.boolean(),
    /** Real minutes a judge has to decide before the request runs out; the steps before it stay on the fast clock (D133). */
    expire_real_min: z.number().min(5).max(60),
    /** A request with the sender's number and no booking code gets that sender's sandbox stay (D49); false = ask for the code. */
    by_phone: z.boolean(),
    /** Minutes in which the same ask again means «how did it go?»; after them it opens a new request with a new link (D121). */
    decision_fresh_min: minutes,
    try_messages: z.array(z.string().min(1)).length(3),
  }),
  web_chat: z.object({ turns_per_visitor_per_day: z.number().int().nonnegative() }),
  /** G-c: one 1–5 question after closed; template {lang} only for the languages listed (else the fallback). */
  csat: z.object({
    delay_min: minutes,
    template: z.string().regex(/^[a-z0-9_]*\{lang\}[a-z0-9_]*$/, "a template name with {lang}"),
    template_langs: z.array(z.string().min(2)).min(1),
    draft_langs: z.array(z.string().min(2)),
    /** The same question as one line under the manager's decision, the first time the chat carries it (T11, D136). */
    in_chat: z.object({
      enabled: z.boolean(),
      outcomes: z.array(z.enum(["approved", "changed", "declined"])).min(1),
      skip_types: z.array(id),
      /** Ask in the chat although the template was accepted by Kipps: on while Meta refuses to deliver it (error 131042). */
      after_template: z.boolean(),
      /** How long a bare 1–5 without a request id still answers the question. */
      open_hours: z.number().positive(),
    }),
  }),
  /** Event follow-up after an approved fix: «Is it working now?» with Yes / No quick replies (JG8). */
  fix_check: z.object({
    delay_min: minutes,
    template: z.string().regex(/^[a-z0-9_]*\{lang\}[a-z0-9_]*$/, "a template name with {lang}"),
    template_langs: z.array(z.string().min(2)).min(1),
    /** Offers after which the guest is asked (a room move, a repair). */
    on_offers: z.array(id).min(1),
  }),
  /** A «No» to the fix check, or a rating at or below csat_at_or_below, reopens the request as a new card (JG8, D34). */
  reopen: z.object({
    csat_at_or_below: z.number().int().min(1).max(5),
    /** The reopened request's priority, by the first one's (one step up; P0 stays for safety). */
    priority: z.record(z.enum(["P0", "P1", "P2", "P3"]), z.enum(["P0", "P1", "P2", "P3"])),
    /** The second card's «Need» slot: {need} = the usual "P1, room move". */
    need: z.string().includes("{need}"),
    /** The second card's «Tried» slot: {why} = one of `why`, {first} = what was done. The card may shorten its end. */
    tried: z.string().min(1),
    why: z.object({ fix_check: z.string().min(1), csat: z.string().min(1) }),
  }),
  /** decide_request: the manager replies «approve <code>» in the same chat (Q3, D100): ./reply-schema.ts. */
  decide_reply: decideReplySchema,
  /** manager_inbox: a listed manager who writes to the bot gets the waiting cards in the chat, no template needed (JG4, D36). */
  manager_inbox: z.object({
    max_cards: z.number().int().min(1).max(10),
    none: z.string().min(1),
    /** {count} = cards listed, {total} = all waiting. */
    head: z.string().includes("{count}"),
    /** One line per card: {need} {guest} {room} {ask} {link}. */
    line: z.string().includes("{link}"),
    /** Added when more are waiting than max_cards: {more}. */
    more: z.string().includes("{more}"),
    /** false = the list carries no decision link and no code: a link then reaches the manager only on the card or alert (T18, D139). */
    links: z.boolean().default(true),
    /** What the list says when links is false: the same words, without a way to decide. */
    without_links: z.object({ head: z.string().includes("{count}"), line: z.string().refine((l) => !/\{(link|code)\}/.test(l), "no {link} or {code} here") }),
  }),
  /** Server-side fallback when the agent misses a function call (J20, D51): ./watch-schema.ts. */
  watch: watchSchema,
  judge_data_delete_on: z.iso.date(),
});

const clauseTypes = [
  "late_checkout",
  "room_move",
  "fee_waiver",
  "refund",
  "complaint_compensation",
  "safety",
  "human_request",
  "unknown_question",
  "pickup",
  "early_checkin",
] as const;
export const escalationType = z.enum(clauseTypes);

export const propertySchema = z.object({
  id,
  name: z.string().min(1),
  city: z.string().min(1),
  country: z.string().length(2),
  fictional: z.literal(true),
  currency: z.string().length(3),
  currency_symbol: z.string().min(1),
  timezone: z.string().min(1),
  guest_languages: z.array(z.string().min(2)).min(1),
  times: z.object({ checkin: hhmm, checkout: hhmm }),
  room_types: z.array(z.object({ id, name: z.string().min(1), night_rate: positive })).min(1),
  rooms: z.array(z.object({ number: z.string().min(1), type: id })).min(1),
  thresholds: z.object({
    late_checkout: z.object({
      auto_until: hhmm,
      auto_occupancy_below_pct: z.number().min(0).max(100),
      manager_until: hhmm,
      suggest_free_from_nights: z.number().int().positive(),
      suggest_pct_of_night_rate: z.number().min(0).max(100),
      after_manager_until: z.literal("full_night_rate"),
    }),
    room_move: z.object({ uninhabitable_issues: z.array(id).min(1), suggest_free_upgrade_when: id }),
    fee_waiver: z.object({ auto_max_amount: z.number().nonnegative(), auto_per_stay: z.number().int().nonnegative() }),
    pickup: z.object({ price: z.number().nonnegative(), window: z.object({ from: hhmm, to: hhmm }) }),
    early_checkin: z.object({ auto_from: hhmm, needs_clean_room: z.boolean() }),
  }),
  clauses: z.record(escalationType, z.string().min(1)),
  faq: z.array(z.object({ topic: id, question_en: z.string().min(1), answer_en: z.string().min(1) })),
  emergency: z.object({ front_desk: z.string().min(1), national_line: z.string().regex(/^\d{3}$/) }),
  enabled: z.boolean(),
});

export const escalationSchema = z.object({
  priorities: z.array(priority).min(1),
  // The request field an offer reads: listed only when the field is usable (`with`) or only when it is not (`without`), D157.
  offer_needs: z.record(id, z.strictObject({ with: id.optional(), without: id.optional() })),
  types: z.record(
    escalationType,
    z.object({
      required: z.array(id),
      // Fields taken from the guest's own words when the agent leaves them empty, so the desk never asks for them (X3a).
      fill_from_text: z.array(id).optional(),
      fill_from_stay: z.record(id, id).optional(),
      // Words an agent puts in such a field when the guest named nothing («any», D153): read as empty.
      unnamed: z.array(z.string().regex(/^[^A-Z_-]+$/)).optional(),
      priority,
      raise: z.object({ to: priority, field: id, in: z.array(id).min(1) }).optional(),
      auto: z.string().min(1).nullable(),
      assign_human_now: z.boolean().optional(),
      offers: z.array(id),
      decline_reasons: z.array(id),
      on_expire: expireOutcome,
    }).refine((t) => t.required.length > 0 || t.assign_human_now === true, {
      message: "a type with no required fields must hand the guest to a person at once (assign_human_now: true)",
      path: ["required"],
    }),
  ),
});

const credits = z.number().int().nonnegative();
export const budgetSchema = z.object({
  unit: z.string().min(1),
  starting_credits: credits,
  allocations: z.object({
    measurements: credits,
    development: credits,
    live_suite: credits,
    video_recording: credits,
    slack: credits,
  }),
  judge_reserve: credits.min(200, "the judge reserve is at least 200 credits"),
  /** Monthly credit price of the one voice number, read on the dashboard (evidence/spikes/S8-price.json); needed for a reserve under 300. */
  voice_number_credits_per_month: credits.optional(),
  judge_reserve_locked_until: z.iso.datetime({ offset: true }),
  guard: z.object({
    margin_above_reserve: credits,
    stops: z.array(id).min(1),
    keeps: z.array(id).min(1),
  }),
  top_up: z.string().min(1),
});

const text = z.string().min(1);
export const guestLangSchema = z.object({
  /** Bodies of the WhatsApp templates in this language (kipps/templates/ is built from them for the template languages). */
  template: z.object({
    guest_update: text,
    csat: text,
    fix_check: text,
    fix_check_buttons: z.array(z.string().min(1).max(20)).length(2),
  }),
  hint: z.record(z.enum(["auto_done", "needs_info", "ask_what", "sent_to_manager", "refused", "duplicate", "busy", "handover", "safety"]), text),
  update: z.object({ waiting: text, learned_intro: text }),
  outcome: z.record(z.enum(["approved", "changed", "declined", "taken_over"]), text),
  expire: z.record(expireOutcome, text),
  offer: z.record(id, text),
  decline_reason: z.record(id, text),
  /** What the guest is told after the desk did it alone, per request type ({placeholders} from the decision detail). */
  done: z.partialRecord(escalationType, text),
  lookup: z.object({ found: text, not_found: text }),
  answer: z.object({ none: text }),
  judge: z.object({ intro: text, auto_intro: text, decide_here: text, decide_within: text, stays_here: text }),
  /** record_csat: thanks for the 1–5 answer, or ask again when it was not one number from 1 to 5. */
  csat: z.object({ ask_in_chat: text, thanks: text, ask_again: text }),
  /** record_fix_check: the answer to «Is it working now?»; `reopened` when No sends the request back to a manager. */
  fix_check: z.object({ thanks: text, reopened: text, ask_again: text }),
});

export type NodConfig = z.infer<typeof nodSchema>;
export type Property = z.infer<typeof propertySchema>;
export type EscalationConfig = z.infer<typeof escalationSchema>;
export type EscalationType = z.infer<typeof escalationType>;
export type Budget = z.infer<typeof budgetSchema>;
export type GuestLang = z.infer<typeof guestLangSchema>;
export const escalationTypes = clauseTypes;
