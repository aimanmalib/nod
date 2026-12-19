// One full escalation of a live run, step by step (docs/LIVE-RUN.md step 4, W3e): the guest asks, the request opens, it goes to
// the duty manager, the manager decides, and the guest gets the answer the next time they write. Times come from the server's
// event log (`events`, rows of this request by `ref`) and `function_calls` (by booking code); the steps are data in
// config/live-run.json `escalation.steps`. No guest text, number or decision link is read or kept.

/** `same_request`: a function call counts only when its answer named this request (function_calls.answered, X2a). */
export type EscalationStep = { step: string; event?: string[]; fn?: string[]; after?: string; any_booking?: boolean; same_request?: boolean; required: boolean };
export type EscalationRequest = { id: string; type: string; priority: string; state: string; outcome: string | null; booking_code: string | null; created_at: string };
export type EventRow = { at: string; kind: string; ref: string | null };
export type CallRow = { at: string; fn: string; status: number; booking_code: string | null; answered?: string | null };

export type StepTime = { step: string; at: string | null; after_ask_s: number | null };
export type Timeline = {
  request: Omit<EscalationRequest, "booking_code" | "created_at">;
  steps: StepTime[];
  complete: boolean;
  missing: string[];
};

type Reader = { prepare(sql: string): { all(...args: (string | number)[]): unknown[] } };

/** Steps must be named once, `after` must name an earlier step, and each step matches events or function calls. */
export function checkSteps(steps: EscalationStep[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const s of steps) {
    if (seen.has(s.step)) problems.push(`step ${s.step} repeats`);
    if (!s.event?.length === !s.fn?.length) problems.push(`step ${s.step} needs either event or fn`);
    if (s.after && !seen.has(s.after)) problems.push(`step ${s.step} comes after ${s.after}, which is not an earlier step`);
    seen.add(s.step);
  }
  return problems;
}

/** The request to follow: `id` when given, else the first one opened at or after `since`. Null when there is none. */
export function pickRequest(db: Reader, since: string, id?: string): EscalationRequest | null {
  const cols = "id, type, priority, state, outcome, booking_code, created_at";
  const rows = id
    ? db.prepare(`SELECT ${cols} FROM escalations WHERE id = ?`).all(id)
    : db.prepare(`SELECT ${cols} FROM escalations WHERE created_at >= ? ORDER BY created_at, id LIMIT 1`).all(since);
  return (rows[0] as EscalationRequest | undefined) ?? null;
}

/** Event rows of the request and the function calls from `from` on (all of them: inbox reads carry no booking code). */
export function requestRows(db: Reader, req: EscalationRequest, from: string): { events: EventRow[]; calls: CallRow[] } {
  const events = db.prepare("SELECT at, kind, ref FROM events WHERE ref = ? ORDER BY id").all(req.id) as EventRow[];
  const calls = db.prepare("SELECT at, fn, status, booking_code, answered FROM function_calls WHERE at >= ? ORDER BY id").all(from) as CallRow[];
  return { events, calls };
}

/** Each step's first matching row at or after the request opened (minus `slackS`) and after its `after` step. */
export function escalationTimeline(req: EscalationRequest, steps: EscalationStep[], rows: { events: EventRow[]; calls: CallRow[] }, slackS: number): Timeline {
  const floor = new Date(Date.parse(req.created_at) - slackS * 1000).toISOString();
  const found = new Map<string, string | null>();
  for (const s of steps) {
    const after = s.after ? found.get(s.after) : floor;
    let at: string | null = null;
    if (after) {
      const events = (s.event ?? []).length ? rows.events.filter((e) => e.ref === req.id && s.event!.includes(e.kind)).map((e) => e.at) : [];
      const calls = (s.fn ?? []).length
        ? rows.calls
            .filter((c) => s.fn!.includes(c.fn) && c.status < 400)
            .filter((c) => s.any_booking || !req.booking_code || !c.booking_code || c.booking_code === req.booking_code)
            .filter((c) => !s.same_request || c.answered === req.id)
            .map((c) => c.at)
        : [];
      at = [...events, ...calls].filter((t) => (s.after ? t > after : t >= after)).sort()[0] ?? null;
    }
    found.set(s.step, at);
  }
  const ask = found.get(steps[0]?.step ?? "") ?? null;
  const secs = (t: string | null) => (t && ask ? Math.round((Date.parse(t) - Date.parse(ask)) / 100) / 10 : null);
  const missing = steps.filter((s) => s.required && !found.get(s.step)).map((s) => s.step);
  const { id, type, priority, state, outcome } = req;
  return {
    request: { id, type, priority, state, outcome },
    steps: steps.map((s) => ({ step: s.step, at: found.get(s.step) ?? null, after_ask_s: secs(found.get(s.step) ?? null) })),
    complete: missing.length === 0,
    missing,
  };
}
