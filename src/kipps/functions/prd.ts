// The answer names the Kipps agent reads (PRD §5.2, kipps/agent.md rule 5). The functions answer in their own words first
// (D9: `result`, `reply`, `outcome`); this adds the names the agent's instructions use, so both stay true (D10):
//   message_hint ← reply · request_action status ← result · check_status decision ← outcome.

/** request_action `result` → the `status` the agent's rule 5 names. Handover and safety are sent to a manager too. */
export const STATUS_OF: Record<string, string> = {
  done: "auto_done",
  needs_info: "needs_info",
  duplicate: "duplicate",
  refused: "refused",
  sent_to_manager: "sent_to_manager",
  handover: "sent_to_manager",
  safety: "sent_to_manager",
  busy: "busy",
  // The decision of the guest's earlier request, asked about again (X2a): the agent sends `message_hint` unchanged.
  answered: "answered",
};

export function withPrdNames(fn: string, body: Record<string, unknown>): Record<string, unknown> {
  const out = { ...body };
  if (typeof body.reply === "string" && !("message_hint" in body)) out.message_hint = body.reply;
  if (fn === "request_action" && typeof body.result === "string") out.status = STATUS_OF[body.result] ?? body.result;
  if (fn === "check_status" && body.found) out.decision = body.outcome ?? null;
  return out;
}
