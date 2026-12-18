import type { WatchConfig } from "@/src/config/watch-schema";
import type { FunctionCall } from "@/src/live/calls";
import type { ChatLine } from "@/src/live/conversation";

// Which guest messages the agent missed (J20, D51). Pure: conversations, the function call log and the clock in, misses out.
// A guest message is judged once it is settle_s old and younger than max_age_min. Its window runs to the next guest message
// in the same chat (or now). A call to any acted_fns function in the window = the agent acted, and nothing is flagged.
// Otherwise: no agent line at all = no_reply; a reply that promises a person (promise_reply words) = promise_reply; a reply with
// an error_reply word = error_reply. An agent answer from its knowledge base with no call is fine and never flagged.
// Calls carry no number, so a call from another chat in the same window also counts as acted (fewer false alarms, D51).

export type Why = "no_reply" | "error_reply" | "promise_reply";

export type Chat = { phone: string; lines: ChatLine[] };

export type Miss = { phone: string; at: string; text: string; why: Why };

const has = (text: string, words: readonly string[]) => {
  const t = text.toLowerCase();
  return words.some((w) => t.includes(w));
};

export function misses(chats: Chat[], calls: FunctionCall[], now: Date, cfg: WatchConfig): Miss[] {
  const out: Miss[] = [];
  const nowMs = now.getTime();
  for (const chat of chats) {
    const lines = [...chat.lines].sort((a, b) => a.at.localeCompare(b.at));
    lines.forEach((line, i) => {
      if (line.from !== "guest" || !line.text.trim()) return;
      const age = nowMs - Date.parse(line.at);
      if (!(age >= cfg.settle_s * 1000 && age <= cfg.max_age_min * 60_000)) return;
      const next = lines.slice(i + 1).find((l) => l.from === "guest");
      const end = next ? next.at : now.toISOString();
      const replies = lines.slice(i + 1).filter((l) => l.from === "agent" && l.at <= end);
      const inWindow = calls.filter((c) => c.at >= line.at && c.at <= end && cfg.acted_fns.includes(c.fn));
      const why = judge(replies.map((r) => r.text), inWindow, cfg);
      if (why) out.push({ phone: chat.phone, at: line.at, text: line.text.trim(), why });
    });
  }
  return out;
}

function judge(replies: string[], calls: FunctionCall[], cfg: WatchConfig): Why | null {
  if (calls.length) return null;
  if (!replies.length) return "no_reply";
  if (replies.some((r) => has(r, cfg.promise_reply))) return "promise_reply";
  if (replies.some((r) => has(r, cfg.error_reply))) return "error_reply";
  return null;
}
