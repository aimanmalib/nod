import type { FunctionCall } from "./calls";
import type { ChatLine } from "./conversation";

// Scores a live run (docs/LIVE-RUN.md): each planned guest message is found in the Kipps conversation, the API function calls Nod
// recorded between it and the next guest message are its calls, and the first agent line after it is its first reply.
// The plan is config/live-run.json; the result is written to evidence/live/<YYYYMMDD>.json without any message text.

export type Expect = "judge" | "resolve" | "escalate" | "needs_info" | "handover";

export type LiveMessage = { id: string; scenario: string | null; lang: string; text: string; expect_fn: string; expect: Expect };

export type LivePlan = {
  per_lang: Record<string, number>;
  min_escalate: number;
  escalation_results: string[];
  target_rate: number;
  window_slack_s: number;
  max_pages: number;
  /** Function answers slower than this are counted (Kipps: under 5 s); see src/live/timing.ts. */
  function_ms_limit: number;
  messages: LiveMessage[];
};

/** What is wrong with a plan (empty = usable): the language mix, enough escalations, one judge mode, unique ids. */
export function checkPlan(p: LivePlan): string[] {
  const problems: string[] = [];
  const want = Object.values(p.per_lang).reduce((a, b) => a + b, 0);
  if (p.messages.length !== want) problems.push(`${p.messages.length} messages, per_lang adds up to ${want}`);
  for (const [lang, n] of Object.entries(p.per_lang)) {
    const got = p.messages.filter((m) => m.lang === lang).length;
    if (got !== n) problems.push(`${lang}: ${got} messages, ${n} planned`);
  }
  const esc = p.messages.filter((m) => m.expect === "escalate").length;
  if (esc < p.min_escalate) problems.push(`${esc} escalations, at least ${p.min_escalate} needed`);
  if (p.messages[0]?.expect_fn !== "judge_mode") problems.push("the first message must start judge mode");
  if (new Set(p.messages.map((m) => m.id)).size !== p.messages.length) problems.push("message ids repeat");
  if (!(Number.isInteger(p.function_ms_limit) && p.function_ms_limit > 0)) problems.push("function_ms_limit must be a whole number of milliseconds");
  return problems;
}

export const norm = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export type MessageResult = {
  id: string;
  scenario: string | null;
  lang: string;
  expect_fn: string;
  expect: Expect;
  sent: boolean;
  called: string[];
  correct: boolean;
  first_reply_s: number | null;
  escalated: boolean;
};

export type RunScore = {
  sent: number;
  planned: number;
  functions_correct: number;
  rate: number;
  meets_target: boolean;
  median_first_reply_s: number | null;
  escalations: { planned: number; live: number; extra: number };
  messages: MessageResult[];
};

/** Match planned messages to guest lines in order, then score each one against the calls and replies in its window. */
export function scoreRun(plan: LivePlan, lines: ChatLine[], calls: FunctionCall[], end: string = new Date().toISOString()): RunScore {
  const guest = lines.filter((l) => l.from === "guest");
  const hits: (ChatLine | null)[] = [];
  let from = 0;
  for (const m of plan.messages) {
    const i = guest.findIndex((l, k) => k >= from && norm(l.text) === norm(m.text));
    hits.push(i < 0 ? null : guest[i]);
    if (i >= 0) from = i + 1;
  }
  const slack = plan.window_slack_s * 1000;
  const t = (iso: string) => new Date(iso).getTime();
  const escWords = new Set(plan.escalation_results);
  const messages = plan.messages.map((m, k): MessageResult => {
    const hit = hits[k];
    const base = { id: m.id, scenario: m.scenario, lang: m.lang, expect_fn: m.expect_fn, expect: m.expect };
    if (!hit) return { ...base, sent: false, called: [], correct: false, first_reply_s: null, escalated: false };
    const start = t(hit.at) - slack;
    const nextGuest = guest.find((l) => t(l.at) > t(hit.at));
    const stop = nextGuest ? t(nextGuest.at) - slack : t(end);
    const inWindow = calls.filter((c) => t(c.at) >= start && t(c.at) < stop);
    const reply = lines.find((l) => l.from === "agent" && t(l.at) > t(hit.at) && t(l.at) < (nextGuest ? t(nextGuest.at) : Infinity));
    const called = inWindow.map((c) => c.fn);
    return {
      ...base,
      sent: true,
      called,
      correct: called.includes(m.expect_fn),
      first_reply_s: reply ? Math.round((t(reply.at) - t(hit.at)) / 100) / 10 : null,
      escalated: inWindow.some((c) => c.result !== null && escWords.has(c.result)),
    };
  });
  const correct = messages.filter((m) => m.correct).length;
  const rate = Math.round((correct / plan.messages.length) * 1000) / 1000;
  const planned = messages.filter((m) => m.expect === "escalate");
  return {
    sent: messages.filter((m) => m.sent).length,
    planned: plan.messages.length,
    functions_correct: correct,
    rate,
    meets_target: rate >= plan.target_rate,
    median_first_reply_s: median(messages.map((m) => m.first_reply_s).filter((x): x is number => x !== null)),
    escalations: {
      planned: planned.length,
      live: planned.filter((m) => m.escalated).length,
      extra: messages.filter((m) => m.escalated && m.expect !== "escalate" && m.expect !== "handover").length,
    },
    messages,
  };
}

// The server-side monitor (src/watch, D51, D61) opens requests of its own. They are counted beside the agent's escalations, never
// in functions_correct, rate or escalations.live: `monitor` is the watch_seen rows of the run that carry a request id (by `why`),
// and reached_manager is agent plus monitor (L3, D62). The rows are read from a copy of the database by src/live/monitor.ts.

export type MonitorRow = { at: string; why: string; escalation_id: string | null };

export type MonitorEscalations = RunScore["escalations"] & { monitor: number; monitor_by_why: Record<string, number>; reached_manager: number };

/** The run's escalations with the monitor's requests beside the agent's: counted by why, and the sum that reached the manager. */
export function withMonitor<T extends RunScore>(score: T, rows: MonitorRow[]): Omit<T, "escalations"> & { escalations: MonitorEscalations } {
  const opened = rows.filter((r) => typeof r.escalation_id === "string" && r.escalation_id !== "");
  const by: Record<string, number> = {};
  for (const r of opened) by[r.why] = (by[r.why] ?? 0) + 1;
  const monitor_by_why = Object.fromEntries(Object.entries(by).sort(([a], [b]) => a.localeCompare(b)));
  return {
    ...score,
    escalations: { ...score.escalations, monitor: opened.length, monitor_by_why, reached_manager: score.escalations.live + opened.length },
  };
}

// Kipps returns only the last 10 messages of a WhatsApp conversation, so a reply time can be read only while its message is still
// among them. docs/LIVE-RUN.md reads the run back after every 4 sends; each read keeps the reply times an earlier read of the same
// run already found (same `since`) and the later read has lost (W3a, D55). Calls always come from Nod's own log, so only reply
// times are carried over.

type Saved = { since?: unknown; messages?: { id?: unknown; first_reply_s?: unknown }[] };

export function keepReplies<T extends RunScore & { since: string }>(prev: unknown, next: T): T & { replies_kept: string[] } {
  const p = (prev && typeof prev === "object" ? prev : {}) as Saved;
  if (p.since !== next.since || !Array.isArray(p.messages)) return { ...next, replies_kept: [] };
  const old = new Map(p.messages.filter((m) => typeof m?.first_reply_s === "number").map((m) => [m.id, m.first_reply_s as number]));
  const kept: string[] = [];
  const messages = next.messages.map((m) => {
    if (m.first_reply_s !== null || !m.sent || !old.has(m.id)) return m;
    kept.push(m.id);
    return { ...m, first_reply_s: old.get(m.id) as number };
  });
  const median_first_reply_s = median(messages.map((m) => m.first_reply_s).filter((x): x is number => x !== null));
  return { ...next, messages, median_first_reply_s, replies_kept: kept };
}
