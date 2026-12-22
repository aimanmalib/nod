import type { EscalationConfig, EscalationType, NodConfig, Property } from "@/src/config/schema";

// The closed vocabulary of the policy engine. The Kipps agent turns a guest's words into a Request; the engine answers with a
// Decision that names the rule it used, so a manager can read why and a test can pin it. Nothing here calls a model or the network.

export type { EscalationType };

/** Parameters as the agent passes them: strings or numbers, keyed by the field names in config/escalation.json. */
export type Fields = Partial<Record<string, string | number | null>>;

export type Request = {
  type: EscalationType;
  fields: Fields;
  /** Salted hash of the number the request came from, when known. Tells two guests with the same words apart (D132). */
  sender?: string;
};

/** Facts from the property system at the moment of asking. A fact the engine needs but does not get sends the request to a person. */
export type Facts = {
  booking?: { code: string; room: string; room_type: string; nights: number };
  /** Share of rooms sold for tomorrow night, 0 to 100. */
  occupancy_tomorrow_pct?: number;
  /** Clean, empty rooms by room type id. */
  free_clean_rooms?: Partial<Record<string, string[]>>;
  /** Charges already waived during this stay. */
  waivers_used?: number;
  /** The guest's room is clean and ready (early check-in). */
  room_clean?: boolean;
  /** answer_lookup found an answer for the question. */
  answer_found?: boolean;
  /** Requests still open for this guest or booking. */
  open?: { id: string; type: EscalationType; key: string }[];
};

/** Request counts in the hour before now, for the two rate limits. */
export type Load = { booking_last_hour: number; functions_last_hour: number };

/** Where the rule lives: the file, the clause the guest is shown, and the threshold that decided (when one did). */
export type ClauseRef = { file: string; clause: string; text: string; threshold?: string };

export type Priority = "P0" | "P1" | "P2" | "P3";

/** Which line of config/lang/<code>.json `hint` the agent shows the guest. */
export type Hint = "auto_done" | "needs_info" | "sent_to_manager" | "refused" | "duplicate" | "busy" | "handover" | "safety";

type Ruled = { type: EscalationType; reason: string; clause: ClauseRef; priority: Priority; hint: Hint };

export type Decision =
  | (Ruled & { kind: "auto"; detail?: Record<string, string | number> })
  | (Ruled & { kind: "manager"; offers: string[]; suggest?: string; assign_human_now: boolean })
  | (Ruled & { kind: "refuse"; detail?: Record<string, string | number> })
  | { kind: "needs_info"; type: EscalationType; missing: string[]; hint: "needs_info" }
  | { kind: "duplicate"; type: EscalationType; of: string; hint: "duplicate" }
  | { kind: "busy"; status: 429; scope: "booking" | "global"; hint: "busy" };

export type DecisionKind = Decision["kind"];

/** The slice of config the engine reads. Passed in, so tests can hand it a frozen copy. */
export type PolicyConfig = {
  propertyFile: string;
  property: Property;
  escalation: EscalationConfig;
  rateLimits: NodConfig["rate_limits"];
};
