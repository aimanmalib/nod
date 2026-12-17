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
