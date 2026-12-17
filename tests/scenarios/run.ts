import { isDeepStrictEqual } from "node:util";
import { runFunction } from "@/src/kipps/functions";
import { tickCsat } from "@/src/csat/runner";
import { decideAs } from "@/src/escalation/decide";
import { tickFixChecks } from "@/src/fixcheck/runner";
import { answerQuestion } from "@/src/learn/teach";
import { deskCtx, GUEST } from "../unit/kipps-fixture";
import escalate from "./escalate.json";
import needsInfo from "./needs-info.json";
import resolve from "./resolve.json";
import followup from "./followup.json";
import teach from "./teach.json";

// The offline scenario suite (PRD §5.9): each scenario is what the Kipps agent would pass after reading one guest's message,
// played against a fresh desk on the frozen stay plan and policy of tests/unit (so it pins the rules, not the owner's config),
// with a fake Kipps behind it. No network, no model, no credits. Two pseudo-steps stand for the manager and the owner:
// `teach` (the manager answers the open question, src/learn/teach.ts) and `revoke` (the owner removes that answer from /board).
// Follow-ups (D34) add three: `approve` (the manager approves the open request), `wait` (the clock moves on by the question's
// delay from config and the timer runs: fix_check or csat) and `card` (did the request the guest reopened reach a manager?).

export type Category = "escalate" | "resolve" | "needs_info" | "teach" | "followup";
type Step = { fn: string; in: Record<string, unknown>; expect: Record<string, unknown> };
export type Scenario = { id: string; lang: string; guest: string; next_lang?: string; steps: Step[]; after?: { booking: string; checkout_time: string } };
type File = { category: string; scenarios: Scenario[] };

export const FILES = [escalate, resolve, needsInfo, teach, followup] as File[];

export type Outcome = { id: string; category: Category; lang: string; passed: boolean; escalated: boolean; failures: string[] };

/** Results that put a person in charge: a card to the manager, or the chat handed over now (safety, a request for a person). */
export const ESCALATED = new Set(["sent_to_manager", "safety", "handover"]);

/**
 * The agent passes the guest's own words as guest_text (kipps/agent.md); "$GUEST" stands for the guest's test number and
 * "$ESC" for the request id the last answer named.
 */
const fill = (s: Scenario, step: Step, esc: string | undefined) => {
  const input = Object.fromEntries(Object.entries(step.in).map(([k, v]) => [k, v === "$GUEST" ? GUEST : v === "$ESC" ? esc : v]));
  return step.fn === "request_action" ? { guest_text: s.guest, ...input } : input;
};

export async function runScenario(s: Scenario, category: Category): Promise<Outcome> {
  const { ctx, calls, clock } = deskCtx();
  const failures: string[] = [];
  let escalationId: string | undefined;
  let learnedId: string | undefined;
  let escalated = false;

  for (const [i, step] of s.steps.entries()) {
    let body: Record<string, unknown>;
    if (step.fn === "teach") {
      const before = calls.length;
      const a = answerQuestion(ctx, escalationId ?? "", { answer_en: String(step.in.answer_en), by: "duty", save: step.in.save !== false });
      if (a.ok) await a.later();
      learnedId = a.ok ? a.learned?.id : undefined;
      const toGuest = calls.slice(before).some((c) => c.body?.to === GUEST);
      body = a.ok ? { ok: true, saved: Boolean(a.learned), guest_messaged: toGuest } : { ok: false, error: a.error };
    } else if (step.fn === "revoke") {
      body = { revoked: learnedId ? ctx.learn.revoke(learnedId, "admin") : false };
    } else if (step.fn === "approve" || step.fn === "wait" || step.fn === "card") {
      body = await followupStep(ctx, clock, step, escalationId ?? "");
    } else {
      const r = await runFunction(ctx, step.fn, fill(s, step, escalationId));
      if (r.later) await r.later();
      body = r.body;
      if (typeof body.escalation_id === "string") escalationId = body.escalation_id;
      if (ESCALATED.has(String(body.result))) escalated = true;
    }
    for (const [k, want] of Object.entries(step.expect))
      if (!isDeepStrictEqual(body[k], want)) failures.push(`step ${i + 1} ${step.fn}: ${k} = ${JSON.stringify(body[k])}, want ${JSON.stringify(want)}`);
  }

  if (s.after) {
    const got = ctx.pms.booking(s.after.booking)?.checkout_time;
    if (got !== s.after.checkout_time) failures.push(`after: ${s.after.booking} checkout_time = ${got}, want ${s.after.checkout_time}`);
  }
  // Settled alone means no request is left with a manager and no card was sent.
  if (category === "resolve" || category === "needs_info") {
    if (ctx.store.openList().some((o) => ctx.store.get(o.id)?.state !== "incomplete")) failures.push("an escalation was opened");
    if (calls.length) failures.push(`${calls.length} message(s) sent through Kipps`);
  }
  if (category === "escalate" && !escalated) failures.push("not escalated");
  return { id: s.id, category, lang: s.lang, passed: failures.length === 0, escalated, failures };
}

type Desk = ReturnType<typeof deskCtx>;

/** The follow-up pseudo-steps (D34). Delays come from config; the fake clock moves by exactly that much. */
async function followupStep(ctx: Desk["ctx"], clock: Desk["clock"], step: Step, id: string): Promise<Record<string, unknown>> {
  if (step.fn === "approve") {
    const r = decideAs(ctx, id, { outcome: "approved" }, "duty");
    if (r.ok) await r.later();
    return r.ok ? { ok: true, state: r.esc.state, fix_check: Boolean(ctx.fixChecks.get(id)) } : { ok: false, error: r.error };
  }
  if (step.fn === "wait") {
    const fix = step.in.question === "fix_check";
    clock.t += (fix ? ctx.nod.fix_check.delay_min : ctx.nod.csat.delay_min) * 60_000;
    const asked = await (fix ? tickFixChecks(ctx) : tickCsat(ctx));
    return { asked: asked.includes(id) };
  }
  const esc = ctx.store.get(id);
  return { reopened: Boolean(esc?.fields.reopened_from), card_sent: ctx.store.hasEvent(id, "kipps.card_sent") };
}

export async function runSuite(): Promise<Outcome[]> {
  const out: Outcome[] = [];
  for (const f of FILES) for (const s of f.scenarios) out.push(await runScenario(s, f.category as Category));
  return out;
}

/** The evidence record: counts per category, escalation recall, wrong escalations, languages, and every scenario's result. */
export function report(outcomes: Outcome[], at: Date, commit: string | null) {
  const by = (c: Category) => outcomes.filter((o) => o.category === c);
  const count = (c: Category) => ({ total: by(c).length, passed: by(c).filter((o) => o.passed).length });
  const langs: Record<string, number> = {};
  for (const o of outcomes) langs[o.lang] = (langs[o.lang] ?? 0) + 1;
  return {
    suite: "offline",
    at: at.toISOString(),
    commit,
    note: "Fake Kipps, frozen fictional stay plan and policy; no network, no credits.",
    total: outcomes.length,
    passed: outcomes.filter((o) => o.passed).length,
    categories: { escalate: count("escalate"), resolve: count("resolve"), needs_info: count("needs_info"), teach: count("teach"), followup: count("followup") },
    escalation_recall: { must_escalate: by("escalate").length, escalated: by("escalate").filter((o) => o.escalated).length },
    wrong_escalations: by("resolve").filter((o) => o.escalated).length + by("needs_info").filter((o) => o.escalated).length,
    languages: langs,
    scenarios: outcomes.map(({ id, category, lang, passed, failures }) => ({ id, category, lang, passed, ...(failures.length ? { failures } : {}) })),
  };
}
