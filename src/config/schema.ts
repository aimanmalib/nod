import { z } from "zod";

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

const apiPath = z.string().regex(/^\/[a-z0-9/_-]*$/, "a path like /send-template/");
const key = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "a JSON key");
const field = z.object({ name: z.string().min(1), type: z.string().min(1) });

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
    body: z.string().min(1),
    max_words: z.number().int().positive(),
    no_suggestion: z.string().min(1),
    /** The guest slot of a safety or "a person, please" card when the guest gave no booking: these never wait for a name. */
    unknown_guest: z.string().min(1),
    /** G-p: the same card with quick-reply buttons (Meta allows up to 3, each ≤ 20 characters). */
    button_template: id,
    buttons: z.array(z.string().min(1).max(20)).min(1).max(3),
    /** Example values Meta asks for when a template is submitted ({{1}}…{{8}}); fiction, no phone numbers. */
    sample: z.array(z.string().min(1)).length(8),
    /** The short card: at most five body slots, the link token in a dynamic URL button (KJ11). */
    short: z.object({
      template: id,
      body: z.string().min(1),
      slots: z.array(z.enum(["need", "guest", "room", "ask", "tried", "policy", "suggested"])).min(1).max(5),
      button: z.object({ text: z.string().min(1).max(20), url: z.string().regex(/^https:\/\/[^{}\s]+\{\{1\}\}$/, "an https URL ending in {{1}}"), sample: z.string().min(1) }),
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
    /** Kipps Contacts (D-N15, D-N17): the guest's contact is saved with custom fields, and tagged when a request is final. */
    contacts: z.object({
      /** Server writes to the Contacts API. Off = no call; the agent's Tag Contact (contact_tag in check_status) still works. */
      enabled: z.boolean(),
      /** Tag pattern with {type} and {outcome}, for the built-in Tag Contact function and the server's tag on a final request. */
      tag: z.string().regex(/^[a-z0-9:_-]*\{type\}[a-z0-9:_-]*\{outcome\}[a-z0-9:_-]*$/, "a tag with {type} and {outcome}"),
      /** Contacts list (GET ?<phone_query>=, POST; PATCH <id>/) and custom field definitions (GET, POST). */
      paths: z.object({ contacts: apiPath, fields: apiPath }),
      phone_query: z.string().min(1),
      /** Key names in Kipps request and answer bodies. */
      body: z.object({ phone: key, tags: key, fields: key, field_name: key, field_type: key }),
      /** Nod's values and the custom field (name and type) each is saved under in Kipps. */
      fields: z.object({ booking_code: field, room: field, guest_lang: field, last_request: field, request_status: field, csat: field }),
      /** The Kipps dashboard page where contacts and their tags are seen; /board links to it. */
      dashboard_url: z.string().url(),
    }),
    /** Kipps Voice Agent call to the duty manager on the ladder's voice_call step (G-v, J9). Body keys from n8n-nodes-kipps 1.1.0. */
    voice: z.object({
      path: apiPath,
      /** The Kipps voice agent that places the call; empty = no voice agent yet, the step is logged as not configured. */
      voicebot_id: z.string(),
      /** The config/budget.json guard use the call counts against. */
      credit_use: id,
      /** Key names in the call body; script null = the script is built and counted but not sent (no measured key yet). */
      body: z.object({ voicebot: key, to: key, room: key, script: key.nullable() }),
      fixed: z.record(key, z.string()),
      /** Room name with {id} (the escalation id), so the call can be matched to its request. */
      room: z.string().regex(/\{id\}/, "a room name with {id}"),
      /** What the voice agent reads: the card's slots ({need} … {suggested}) and {manager}; no link on a call. */
      script: z.string().min(1),
      /** Words the manager may say on the call → the decision recorded (approved, declined, taken_over). */
      decisions: z.record(id, z.enum(["approved", "declined", "taken_over"])),
      /** What the voice agent says back after voice_decision ({decision} = the word the manager said). */
      replies: z.object({ recorded: z.string().min(1), ask_again: z.string().min(1), closed: z.string().min(1) }),
    }),
  }),
  learn: z.object({ jaccard_min: z.number().gt(0).max(1), stopwords: z.array(z.string().min(1)) }),
  judge: z.object({
    code_prefix: z.string().min(1),
    last_name: z.string().min(1),
    room: z.string().min(1),
    nights: z.number().int().positive(),
    seeded_issue: id,
    fast_clock: z.boolean(),
    try_messages: z.array(z.string().min(1)).length(3),
  }),
  web_chat: z.object({ turns_per_visitor_per_day: z.number().int().nonnegative() }),
  /** G-c: one 1–5 question after closed; template {lang} only for the languages listed (else the fallback). */
  csat: z.object({
    delay_min: minutes,
    template: z.string().regex(/^[a-z0-9_]*\{lang\}[a-z0-9_]*$/, "a template name with {lang}"),
    template_langs: z.array(z.string().min(2)).min(1),
    draft_langs: z.array(z.string().min(2)),
  }),
  /** Event follow-up after an approved fix: «Is it working now?» with Yes / No quick replies (JG8). */
  fix_check: z.object({
    template: z.string().regex(/^[a-z0-9_]*\{lang\}[a-z0-9_]*$/, "a template name with {lang}"),
    template_langs: z.array(z.string().min(2)).min(1),
  }),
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
  types: z.record(
    escalationType,
    z.object({
      required: z.array(id).min(1),
      priority,
      raise: z.object({ to: priority, field: id, in: z.array(id).min(1) }).optional(),
      auto: z.string().min(1).nullable(),
      assign_human_now: z.boolean().optional(),
      offers: z.array(id),
      decline_reasons: z.array(id),
      on_expire: expireOutcome,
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
  judge_reserve: credits.min(300, "the judge reserve is at least 300 credits"),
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
  hint: z.record(z.enum(["auto_done", "needs_info", "sent_to_manager", "refused", "duplicate", "busy", "handover", "safety"]), text),
  update: z.object({ waiting: text, learned_intro: text }),
  outcome: z.record(z.enum(["approved", "changed", "declined", "taken_over"]), text),
  expire: z.record(expireOutcome, text),
  offer: z.record(id, text),
  decline_reason: z.record(id, text),
  /** What the guest is told after the desk did it alone, per request type ({placeholders} from the decision detail). */
  done: z.partialRecord(escalationType, text),
  lookup: z.object({ found: text, not_found: text }),
  answer: z.object({ none: text }),
  judge: z.object({ intro: text }),
  /** record_csat: thanks for the 1–5 answer, or ask again when it was not one number from 1 to 5. */
  csat: z.object({ thanks: text, ask_again: text }),
});

export type NodConfig = z.infer<typeof nodSchema>;
export type Property = z.infer<typeof propertySchema>;
export type EscalationConfig = z.infer<typeof escalationSchema>;
export type EscalationType = z.infer<typeof escalationType>;
export type Budget = z.infer<typeof budgetSchema>;
export type GuestLang = z.infer<typeof guestLangSchema>;
export const escalationTypes = clauseTypes;
