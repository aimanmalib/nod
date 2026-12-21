import type { Ctx } from "../desk";
import { recordCall } from "@/src/live/calls";
import { sessionPhone, withSessionPhone, type RequestMeta } from "../session";
import { answerLookup } from "./answer";
import { recordCsat } from "./csat";
import { recordFixCheck } from "./fixcheck";
import { checkStatus } from "./status";
import { decideRequest } from "./decide-reply";
import { guestContext } from "./context";
import { judgeMode } from "./judge";
import { managerInbox, senderClass } from "./inbox";
import { lookupBooking } from "./lookup";
import { requestAction } from "./request";
import { voiceDecision } from "./voice";
import { withPrdNames } from "./prd";
import { bad, type Fn, type FnResult, type Input } from "./shape";

// The API functions the Kipps agent calls (PRD §5.2): POST /api/kipps/<secret>/<name> with the parameters as JSON.

export const FUNCTIONS: Record<string, Fn> = {
  lookup_booking: lookupBooking,
  answer_lookup: answerLookup,
  request_action: requestAction,
  check_status: checkStatus,
  judge_mode: judgeMode,
  record_csat: recordCsat,
  record_fix_check: recordFixCheck,
  manager_inbox: managerInbox,
  // The same inbox under a name Kipps has never stored: four tries never got manager_inbox past Kipps to this route (D77).
  manager_cards: managerInbox,
  guest_context: guestContext,
  // The manager decides by replying «approve <code>» in the same chat (Q3, D100).
  decide_request: decideRequest,
};

/** Functions behind a gate in kipps/functions.json: served, but each answers gate_closed until its gate opens (G-v: sla.voice_enabled). */
export const GATED: Record<string, Fn> = { voice_decision: voiceDecision };

/** Parameters as the agent sent them: a flat object, or wrapped in `parameters` / `arguments` (both accepted until S1 measures it). */
export function unwrap(body: unknown): Input | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const inner = [b.parameters, b.arguments].find((v) => v && typeof v === "object" && !Array.isArray(v)) as Input | undefined;
  return inner ? { ...b, ...inner } : b;
}

/**
 * Run one function. Every call counts against functions_per_hour; request_action also counts per booking inside the engine.
 * A function that throws answers 500 with a handover, so the guest is never left without a person. Every call is recorded in
 * function_calls (src/live/calls.ts) for the live run reader, with the milliseconds Nod took (D55): an unknown function name and
 * a body that is not a JSON object too, so a call the agent made in a wrong shape shows up instead of vanishing.
 */
export async function runFunction(ctx: Ctx, name: string, body: unknown, meta?: RequestMeta): Promise<FnResult> {
  const t0 = performance.now();
  const raw = unwrap(body);
  const s = raw ? sessionPhone(raw, meta, ctx.nod.kipps.session_phone) : null;
  const input = raw && s ? withSessionPhone(raw, s) : raw;
  const r = await answer(ctx, name, input);
  const ms = performance.now() - t0;
  recordCall(ctx.db, ctx.now(), name, r.status, r.body, input, senderClass(ctx, input), s ?? undefined, ms);
  return r;
}

async function answer(ctx: Ctx, name: string, input: Input | null): Promise<FnResult> {
  const fn = FUNCTIONS[name] ?? GATED[name];
  if (!fn) return { status: 404, body: { ok: false, error: "unknown_function" } };
  if (!input) return bad("bad_json", "the body must be a JSON object");
  if (name !== "request_action") {
    const now = ctx.now().getTime();
    const busy = ctx.rate.load(undefined, now).functions_last_hour >= ctx.nod.rate_limits.functions_per_hour;
    if (busy) return { status: 429, body: withPrdNames(name, { ok: false, result: "busy" }) };
    ctx.rate.hit(undefined, now);
  }
  try {
    const r = await fn(ctx, input);
    return { ...r, body: withPrdNames(name, r.body) };
  } catch (e) {
    ctx.log.append({ kind: "desk.function_failed", data: { fn: name, error: e instanceof Error ? e.message : String(e) } });
    return { status: 500, body: { ok: false, error: "failed", handover: true } };
  }
}
