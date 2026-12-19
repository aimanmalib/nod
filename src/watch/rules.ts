import type { WatchConfig } from "@/src/config/watch-schema";
import type { FunctionCall } from "@/src/live/calls";
import type { ChatLine } from "@/src/live/conversation";

// Which guest messages the agent missed (J20, D51, D61). Pure: conversations, the function call log and the clock in, misses out.
// A guest message is judged once it is settle_s old and younger than max_age_min. Its window runs to the next guest message
// in the same chat (or now). A call to any acted_fns function in the window = the agent acted, and nothing is flagged — except,
// with judge.by_phone and stuck_needs_info, when the only calls are request_action → needs_info with no sender number
// (needs_info_no_number: the agent stopped at «booking code?»). With no call: no agent line at all = no_reply; a reply that asks
// leave to act (offer_reply words) = offer_reply; a reply that promises a person (promise_reply words) = promise_reply; a reply
// with an error_reply word = error_reply. An agent answer from its knowledge base with no call is fine and never flagged.
// Calls carry no number, so a call from another chat in the same window also counts as acted (fewer false alarms, D51).

export type Why = "no_reply" | "error_reply" | "promise_reply" | "offer_reply" | "needs_info_no_number";

export type Chat = { phone: string; lines: ChatLine[] };

export type Miss = { phone: string; at: string; text: string; why: Why };

/** A guest line asking for judge mode with no judge_mode call that linked a number (D61); `code` = the stay judge_mode made. */
export type JudgeLink = { phone: string; at: string; code: string | null };

export type Opts = { byPhone: boolean };

const has = (text: string, words: readonly string[]) => {
  const t = text.toLowerCase();
  return words.some((w) => t.includes(w));
};

const noNumber = (c: FunctionCall) => c.sender === "none" && (c.sender_from ?? "none") === "none";

type Window = { phone: string; line: ChatLine; replies: string[]; calls: FunctionCall[] };

/** Every guest line old enough to judge and young enough to matter, with the agent lines and calls up to the next guest line. */
function windows(chats: Chat[], calls: FunctionCall[], now: Date, cfg: WatchConfig): Window[] {
  const out: Window[] = [];
  const nowMs = now.getTime();
  for (const chat of chats) {
    const lines = [...chat.lines].sort((a, b) => a.at.localeCompare(b.at));
    lines.forEach((line, i) => {
      if (line.from !== "guest" || !line.text.trim()) return;
      const age = nowMs - Date.parse(line.at);
      if (!(age >= cfg.settle_s * 1000 && age <= cfg.max_age_min * 60_000)) return;
      const next = lines.slice(i + 1).find((l) => l.from === "guest");
      const end = next ? next.at : now.toISOString();
      const replies = lines.slice(i + 1).filter((l) => l.from === "agent" && l.at <= end).map((r) => r.text);
      out.push({ phone: chat.phone, line, replies, calls: calls.filter((c) => c.at >= line.at && c.at <= end) });
    });
  }
  return out;
}

export function misses(chats: Chat[], calls: FunctionCall[], now: Date, cfg: WatchConfig, opts: Opts = { byPhone: false }): Miss[] {
  return windows(chats, calls, now, cfg).flatMap((w) => {
    const why = judge(w.replies, w.calls.filter((c) => cfg.acted_fns.includes(c.fn)), cfg, opts);
    return why ? [{ phone: w.phone, at: w.line.at, text: w.line.text.trim(), why }] : [];
  });
}

/** Guest lines that asked for judge mode where no judge_mode call carried the sender's number (only with judge.by_phone). */
export function judgeLinks(chats: Chat[], calls: FunctionCall[], now: Date, cfg: WatchConfig, opts: Opts): JudgeLink[] {
  if (!opts.byPhone) return [];
  return windows(chats, calls, now, cfg).flatMap((w) => {
    if (!has(w.line.text, cfg.judge_text)) return [];
    const jm = w.calls.filter((c) => c.fn === "judge_mode");
    if (jm.some((c) => !noNumber(c))) return [];
    return [{ phone: w.phone, at: w.line.at, code: jm.find((c) => c.booking_code)?.booking_code ?? null }];
  });
}

function judge(replies: string[], calls: FunctionCall[], cfg: WatchConfig, opts: Opts): Why | null {
  if (calls.length) {
    const stuck = calls.every((c) => c.fn === "request_action" && c.result === "needs_info" && noNumber(c));
    return opts.byPhone && cfg.stuck_needs_info && stuck ? "needs_info_no_number" : null;
  }
  if (!replies.length) return "no_reply";
  if (cfg.offer_reply.length && replies.some((r) => has(r, cfg.offer_reply))) return "offer_reply";
  if (replies.some((r) => has(r, cfg.promise_reply))) return "promise_reply";
  if (replies.some((r) => has(r, cfg.error_reply))) return "error_reply";
  return null;
}
