// The life of one escalation, as a closed set of states and the moves allowed between them (PRD §5.5).
// Pure: no database, no clock. The store (./store.ts) refuses any move this table does not allow.
//
//   draft → incomplete → draft            (a required card field is empty: no card is sent, H3)
//   draft → sent → reminded → backup → voice   (the SLA ladder, ./sla.ts)
//   any waiting state → decided(approved | changed | declined | taken_over) → executed → closed
//   any waiting state → expired (outcome from config/escalation.json on_expire) → closed, or → decided when it stays open

export const STATES = ["draft", "incomplete", "sent", "reminded", "backup", "voice", "decided", "executed", "closed", "expired"] as const;
export type State = (typeof STATES)[number];

export const OUTCOMES = ["approved", "changed", "declined", "taken_over"] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** States in which the manager has not answered yet and the SLA ladder runs. */
export const WAITING: readonly State[] = ["sent", "reminded", "backup", "voice"];

const MOVES: Record<State, readonly State[]> = {
  draft: ["incomplete", "sent"],
  incomplete: ["draft"],
  sent: ["reminded", "backup", "voice", "decided", "expired"],
  reminded: ["backup", "voice", "decided", "expired"],
  backup: ["voice", "decided", "expired"],
  voice: ["decided", "expired"],
  decided: ["executed", "closed"],
  executed: ["closed"],
  expired: ["decided", "closed"],
  closed: [],
};

/** Expire outcomes after which the request stays open and a manager can still decide it. */
export const STAYS_OPEN = /^stay_open/;

/** The expire outcome that hands the request to a person at the desk. A manager can still decide it, but nobody owes the guest
 *  an answer to it by a set time, so the same ask later is a new request, not a repeat (D132). */
export const WITH_PERSON = "stay_open_with_person";

export function canMove(from: State, to: State, expiredOutcome?: string | null): boolean {
  if (!MOVES[from].includes(to)) return false;
  if (from === "expired" && to === "decided") return STAYS_OPEN.test(expiredOutcome ?? "");
  return true;
}

export const isWaiting = (s: State) => WAITING.includes(s);

/** A decision a manager can still make: waiting, or expired with an outcome that keeps the request open. */
export const isDecidable = (s: State, outcome?: string | null) => isWaiting(s) || (s === "expired" && STAYS_OPEN.test(outcome ?? ""));

/** The state a ladder action leads to; null when the action does not change the state (a guest update, a skipped call). */
export function stateAfter(action: string, voiceEnabled: boolean): State | null {
  switch (action) {
    case "remind_primary":
      return "reminded";
    case "notify_backup":
      return "backup";
    case "voice_call":
      return voiceEnabled ? "voice" : null;
    case "expire":
      return "expired";
    default:
      return null;
  }
}

/** A later ladder state never moves back: a reminder that fires after the backup was paged leaves the state at backup. */
export function forwardOnly(from: State, to: State | null): State | null {
  if (!to) return null;
  const order = WAITING.indexOf(from);
  const next = WAITING.indexOf(to);
  if (next >= 0 && order >= 0 && next <= order) return null;
  return canMove(from, to) ? to : null;
}
