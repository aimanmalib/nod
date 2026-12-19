import type { WatchConfig } from "@/src/config/watch-schema";
import { watchSchema } from "@/src/config/watch-schema";
import type { FunctionCall, Sender } from "@/src/live/calls";
import type { ChatLine } from "@/src/live/conversation";
import { deskCtx } from "./kipps-fixture";
import { NOW } from "./pms-fixture";

// Shared by the monitor tests (D51, D61). Frozen config here, so the tests do not pin the word lists in config/nod.json.

export const WATCH: WatchConfig = watchSchema.parse({
  enabled: true,
  path: "/integrations/whatsapp-conversation-by-number/",
  poll_s: 60,
  settle_s: 90,
  max_age_min: 30,
  max_pages: 2,
  acted_fns: ["request_action", "answer_lookup", "judge_mode"],
  error_reply: ["trouble", "try again"],
  promise_reply: ["manager"],
  offer_reply: ["would you like me to", "kya main aapke liye", "adakah anda mahu saya"],
  judge_text: ["judge mode"],
  stuck_needs_info: true,
  reason: "agent_missed",
  ask_en: "Guest wrote: {text}",
  tried: "{why}; monitor",
  why: { no_reply: "no answer", error_reply: "error reply", promise_reply: "promised a person", offer_reply: "offered", needs_info_no_number: "stuck" },
  unknown_room: "not given",
});

export const ago = (s: number) => new Date(NOW.getTime() - s * 1000).toISOString();
/** Kipps writes times without a zone. */
export const kippsAt = (s: number) => ago(s).replace("Z", "");
export const guest = (s: number, text: string): ChatLine => ({ from: "guest", text, at: ago(s) });
export const agent = (s: number, text: string): ChatLine => ({ from: "agent", text, at: ago(s) });
export const call = (s: number, fn: string, o: Partial<FunctionCall> & { sender?: Sender } = {}): FunctionCall => ({
  at: ago(s),
  fn,
  status: 200,
  result: "ok",
  booking_code: null,
  sender: "other",
  ...o,
});

export type Msg = { role: string; content: string; created_at: string };
export type Conv = { phone_number: string; messages: Msg[] };
export const page = (convs: Conv[]) => ({ results: convs.map((c) => ({ ...c, has_more_messages: false })) });

export function watchDesk(pages: unknown[], o: { enabled?: boolean; status?: number; byPhone?: boolean; watch?: Partial<WatchConfig> } = {}) {
  let n = 0;
  return deskCtx({
    reply: (c) => {
      if (c.method === "GET" && c.url.includes(WATCH.path)) return Response.json(pages[n++] ?? { results: [] }, { status: o.status ?? 200 });
      return Response.json({ ok: true });
    },
    nod: (nod) => ({
      ...nod,
      watch: { ...WATCH, ...o.watch, enabled: o.enabled ?? true },
      judge: { ...nod.judge, by_phone: o.byPhone ?? nod.judge.by_phone },
    }),
  });
}

export const reads = (calls: { method: string; url: string }[]) => calls.filter((c) => c.method === "GET" && c.url.includes(WATCH.path));
