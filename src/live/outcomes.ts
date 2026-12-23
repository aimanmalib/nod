import type { FunctionCall } from "./calls";
import type { Expect } from "./score";

// What the guest got back in a live run, beyond which function was called (docs/LIVE-RUN.md, "What the guest got back"): was each
// request decided by the manager in time, did the server answer carry the decision, did the guest hear it, and which replies were
// invented. The tester's sheet holds what only the chat shows (times, reply kinds); requests and calls come from the server.

export const REPLY_KINDS = ["answer", "question", "wrong_fact", "false_approval", "error", "platform", "none", "not_seen"] as const;
export type ReplyKind = (typeof REPLY_KINDS)[number];

export type SheetMessage = { id: string; at: string; reply_at: string | null; reply: ReplyKind; reply_lang?: string };
/** The guest's question after a decision, asked for the request that message `for` opened. `heard`: the reply gave the decision. */
export type SheetAsk = { for: string; at: string; reply_at: string | null; reply: ReplyKind; heard: boolean };
export type OutcomeSheet = {
  /** `used` = the chat has older answers in its history, which the agent may repeat (D123). */
  chat: "clean" | "used";
  model: string;
  server_version: string;
  deploys: number;
  resends: string[];
  messages: SheetMessage[];
  asks: SheetAsk[];
  ended_at: string;
};
export type Request = { id: string; created_at: string; booking_code: string | null; outcome: string | null; decided_at: string | null };
/** The server's note that the agent passed an old judge stay's code and the sender's current stay was used instead (D101). */
export type StayReplaced = { at: string; booking_code: string | null };
export type PlannedMessage = { id: string; lang: string; expect_fn: string; expect: Expect };
export type OutcomePlan = { decide_within_s: number; manager_outcomes: string[]; ask: string };

const KEYS = ["chat", "model", "server_version", "deploys", "resends", "messages", "asks", "ended_at"];
const MESSAGE_KEYS = ["id", "at", "reply_at", "reply", "reply_lang"];
const ASK_KEYS = ["for", "at", "reply_at", "reply", "heard"];
const isTime = (v: unknown): v is string => typeof v === "string" && /([zZ]|[+-]\d\d:?\d\d)$/.test(v) && !Number.isNaN(Date.parse(v));
const extra = (o: object, keys: string[], where: string) => Object.keys(o).filter((k) => !keys.includes(k)).map((k) => `${where}: unknown key ${k}`);
/** A row that heard something has a time, and the time is after the guest's line. */
const reply = (m: Partial<SheetMessage | SheetAsk>, where: string) => {
  if (!isTime(m.at)) return [`${where}: at must be an ISO time with a zone`];
  if (!REPLY_KINDS.includes(m.reply as ReplyKind)) return [`${where}: unknown reply kind`];
  if (m.reply_at === null) return [];
  return isTime(m.reply_at) && Date.parse(m.reply_at) > Date.parse(m.at) ? [] : [`${where}: reply_at must be later than at, or null`];
};

/** Problems of a sheet; empty = usable. Unknown keys are refused, so no guest text, number or link can travel into the evidence. */
export function checkOutcomeSheet(raw: unknown, plan: { id: string }[]): string[] {
  const s = (raw ?? {}) as Partial<OutcomeSheet>;
  const out = extra(s, KEYS, "sheet");
  if (s.chat !== "clean" && s.chat !== "used") out.push("chat must be clean or used");
  if (typeof s.model !== "string" || !/^[a-z][a-z0-9.-]{2,40}$/.test(s.model)) out.push("model must be a model id");
  if (typeof s.server_version !== "string" || !/^\d+\.\d+\.\d+$/.test(s.server_version)) out.push("server_version must be like 1.0.16");
  if (!Number.isInteger(s.deploys) || s.deploys! < 0) out.push("deploys must be a whole number");
  if (!isTime(s.ended_at)) out.push("ended_at must be an ISO time with a zone");
  if (!Array.isArray(s.messages) || !Array.isArray(s.asks) || !Array.isArray(s.resends)) return [...out, "messages, asks and resends must be lists"];
  const order = plan.map((m) => m.id);
  for (const id of s.resends) if (!order.includes(id)) out.push(`resends: unknown id ${JSON.stringify(id)}`);
  const place = s.messages.map((m) => order.indexOf(m?.id));
  s.messages.forEach((m, i) => {
    if (place[i] < 0) return out.push(`message ${i + 1}: unknown id`);
    if (m.reply_lang !== undefined && !/^[a-z]{2}(-[A-Z][a-z]{3})?$/.test(m.reply_lang)) out.push(`${m.id}: reply_lang must be a language tag`);
    return out.push(...extra(m, MESSAGE_KEYS, m.id), ...reply(m, m.id));
  });
  if (place.some((n, i) => i > 0 && n <= place[i - 1])) out.push("messages must follow the planned order, each once");
  const times = s.messages.map((m) => Date.parse(m?.at));
  if (times.some((t, i) => i > 0 && t <= times[i - 1])) out.push("message times must rise");
  for (const k of s.asks) {
    const where = `ask for ${k?.for}`;
    const of = s.messages.find((m) => m.id === k?.for);
    if (!of) out.push(`${where}: no such message in the sheet`);
    else out.push(...extra(k, ASK_KEYS, where), ...reply(k, where), ...(Date.parse(k.at) > Date.parse(of.at) ? [] : [`${where}: asked before the message`]));
    if (typeof k?.heard !== "boolean") out.push(`${where}: heard must be true or false`);
  }
  return out;
}

const seconds = (from: string, to: string | null) => (to ? Math.round((Date.parse(to) - Date.parse(from)) / 100) / 10 : null);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length ? (s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) * 5) / 10) : null;
};

export type RequestOutcome = { outcome: string | null; decided: boolean; decided_after_s: number | null; in_time: boolean; answer_sent: boolean; guest_told: boolean };
export type OutcomeRow = { id: string; lang: string; planned: Expect; reply_s: number | null; reply: ReplyKind; reply_lang?: string; called: string[]; result: string[]; request: RequestOutcome | null };

type Input = { plan: OutcomePlan; messages: PlannedMessage[]; sheet: OutcomeSheet; calls: FunctionCall[]; requests: Request[]; replaced?: StayReplaced[]; slackS: number };

/** One row per message and per ask, and the totals; every total is counted here, none is typed in. */
export function guestOutcomes({ plan, messages, sheet, calls, requests, replaced = [], slackS }: Input) {
  const slack = slackS * 1000;
  const starts = [...sheet.messages, ...sheet.asks].map((l) => Date.parse(l.at) - slack).sort((a, b) => a - b);
  const end = Date.parse(sheet.ended_at);
  const inWindow = (at: string, line: string) => {
    const start = Date.parse(line) - slack;
    const t = Date.parse(at);
    return t >= start && t < (starts.find((s) => s > start) ?? end);
  };
  const got = (line: string) => {
    const own = calls.filter((c) => inWindow(c.at, line));
    return { called: own.map((c) => c.fn), result: own.map((c) => c.result).filter((r): r is string => r !== null), own };
  };
  const rows = messages.flatMap((m): OutcomeRow[] => {
    const sent = sheet.messages.find((x) => x.id === m.id);
    if (!sent) return [];
    const { called, result, own } = got(sent.at);
    // A request of another booking opened in the same minute is somebody else's. A call is logged with the code the agent passed;
    // when the server replaced an old judge stay's code, the stay it used belongs to this guest too.
    const codes = new Set([...own.map((c) => c.booking_code), ...replaced.filter((x) => inWindow(x.at, sent.at)).map((x) => x.booking_code)].filter(Boolean));
    const req = requests.find((r) => inWindow(r.created_at, sent.at) && (!codes.size || !r.booking_code || codes.has(r.booking_code)));
    const base = { id: m.id, lang: m.lang, planned: m.expect, reply_s: seconds(sent.at, sent.reply_at), reply: sent.reply, ...(sent.reply_lang ? { reply_lang: sent.reply_lang } : {}), called, result };
    if (!req) return [{ ...base, request: null }];
    const byManager = req.decided_at !== null && plan.manager_outcomes.includes(req.outcome ?? "");
    const decided_after_s = byManager ? seconds(req.created_at, req.decided_at) : null;
    const carried = byManager && calls.some((c) => c.answered === req.id && c.status < 400 && c.at >= req.decided_at! && Date.parse(c.at) <= end);
    const heard = sheet.asks.some((k) => k.for === m.id && k.heard);
    return [{ ...base, request: { outcome: req.outcome, decided: byManager, decided_after_s, in_time: decided_after_s !== null && decided_after_s <= plan.decide_within_s, answer_sent: carried, guest_told: carried && heard } }];
  });
  const asks = sheet.asks.map((k) => {
    const { called, result } = got(k.at);
    return { for: k.for, reply_s: seconds(k.at, k.reply_at), reply: k.reply, heard: k.heard, called, result };
  });
  const lines = [...rows.map((r) => ({ line: r.id, reply: r.reply, reply_s: r.reply_s })), ...asks.map((k) => ({ line: `${k.for}-ask`, reply: k.reply, reply_s: k.reply_s }))];
  const kinds = (k: ReplyKind) => lines.filter((l) => l.reply === k).map((l) => l.line);
  const times = lines.map((l) => l.reply_s).filter((x): x is number => x !== null);
  const count = (xs: OutcomeRow[]) => ({
    requests: xs.length,
    decided: xs.filter((r) => r.request?.decided).length,
    decided_in_time: xs.filter((r) => r.request?.in_time).length,
    answer_sent: xs.filter((r) => r.request?.answer_sent).length,
    guest_told: xs.filter((r) => r.request?.guest_told).length,
  });
  const opened = rows.filter((r) => r.request);
  const escalate = rows.filter((r) => r.planned === "escalate");
  return {
    messages: rows,
    asks,
    totals: {
      replies: times.length,
      reply_s_min: times.length ? Math.min(...times) : null,
      reply_s_median: median(times),
      reply_s_max: times.length ? Math.max(...times) : null,
      planned_escalations: { planned: messages.filter((m) => m.expect === "escalate").length, ...count(escalate.filter((r) => r.request)) },
      all_requests: count(opened),
      wrong_facts: kinds("wrong_fact"),
      approvals_claimed_without_decision: kinds("false_approval"),
      no_reply: kinds("none"),
      reply_text_not_seen: kinds("not_seen"),
      asked_instead_of_acting: rows.filter((r) => r.planned === "resolve" && r.result.includes("needs_info")).map((r) => r.id),
      deploys_in_window: sheet.deploys,
      resends: sheet.resends,
    },
  };
}

export type TamilMessage = PlannedMessage & { text: string; expect_result: string | null; scenario?: string };

/** The Tamil messages: right when the planned function was called with the planned result, and answered in Tamil when the reply was. */
export function scoreTamil(plan: TamilMessage[], out: ReturnType<typeof guestOutcomes>) {
  const messages = plan.map((p) => {
    const r = out.messages.find((m) => m.id === p.id);
    const correct = Boolean(r?.called.includes(p.expect_fn) && (p.expect_result === null || r.result.includes(p.expect_result)));
    return { id: p.id, lang: p.lang, scenario: p.scenario ?? null, expect_fn: p.expect_fn, expect_result: p.expect_result, sent: Boolean(r), correct, ...(r ? { reply: r.reply, reply_lang: r.reply_lang ?? null, reply_s: r.reply_s, called: r.called, result: r.result, request: r.request } : {}) };
  });
  const tamil = messages.filter((m) => m.lang === "ta");
  return {
    messages,
    totals: {
      planned: tamil.length,
      sent: tamil.filter((m) => m.sent).length,
      right_function_and_result: tamil.filter((m) => m.correct).length,
      answered_in_tamil: tamil.filter((m) => m.reply_lang === "ta" && m.reply === "answer").length,
    },
  };
}
