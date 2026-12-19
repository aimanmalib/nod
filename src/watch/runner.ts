import { createHash } from "node:crypto";
import type { Ctx } from "@/src/kipps/desk";
import { knownJudgeStay } from "@/src/kipps/functions/judge-stay";
import { requestAction } from "@/src/kipps/functions/request";
import { fill } from "@/src/kipps/texts";
import { callsSince } from "@/src/live/calls";
import { conversationsOf, pickConversation } from "@/src/live/conversation";
import { linkJudges } from "./judge";
import { misses, type Chat, type Miss } from "./rules";

// The monitor's timer (J20, D51): every watch.poll_s it reads the WhatsApp conversations in Kipps (one GET, up to max_pages),
// finds the guest messages the agent missed (./rules.ts) and opens one human_request for each, through the same request_action
// path the agent uses, so the card, the ladder and /board work as usual. A manager's own chat is never judged. Each message is
// acted on once: a salted hash of number + time is kept in watch_seen. Off unless config/nod.json watch.enabled is true.
// With judge.by_phone (D61) it first links a judge stay to chats that asked for judge mode (./judge.ts), and a request stuck at
// needs_info with no number is opened on that chat's judge stay; a chat with no judge stay is left alone (a real guest needs a code).

export type WatchResult = { why: Miss["why"]; escalation_id: string | null; result: string };

const digits = (s: string) => s.replace(/\D/g, "");

/** Every conversation in the pages, as a number and its lines. */
export function chatsOf(pages: unknown[]): Chat[] {
  const phones = conversationsOf(pages)
    .map((c) => (typeof c.phone_number === "string" ? c.phone_number : ""))
    .filter((p) => digits(p));
  return [...new Set(phones)].map((phone) => ({ phone, lines: pickConversation(pages, phone).lines }));
}

const seenKey = (ctx: Ctx, m: Miss) => createHash("sha256").update(`${ctx.secret}:${digits(m.phone)}:${m.at}`).digest("hex");

async function readPages(ctx: Ctx): Promise<unknown[] | null> {
  const cfg = ctx.nod.watch;
  const base = ctx.client.baseUrl.replace(/\/$/, "");
  const pages: unknown[] = [];
  let path: string | null = cfg.path;
  while (path && pages.length < cfg.max_pages) {
    const r = await ctx.client.request("GET", path, "watch");
    if (!r.ok) {
      ctx.log.append({ kind: "watch.read_failed", data: { reason: r.reason, page: pages.length + 1 } });
      return pages.length ? pages : null;
    }
    pages.push(r.data);
    const next = (r.data as { next?: unknown })?.next;
    path = typeof next === "string" && next.startsWith(`${base}/`) ? next.slice(base.length) : null;
  }
  return pages;
}

/** One pass: read, judge, open a request for each new miss. Returns what it opened. */
export async function tickWatch(ctx: Ctx): Promise<WatchResult[]> {
  const cfg = ctx.nod.watch;
  if (!cfg.enabled || !ctx.client.configured) return [];
  const pages = await readPages(ctx);
  if (!pages) return [];
  const now = ctx.now();
  const since = new Date(now.getTime() - cfg.max_age_min * 60_000).toISOString();
  const chats = chatsOf(pages).filter((c) => !ctx.managers.isManager(c.phone));
  const seen = ctx.db.prepare("SELECT 1 FROM watch_seen WHERE key = ?");
  const calls = callsSince(ctx.db, since);
  linkJudges(ctx, chats, calls);
  const byPhone = ctx.nod.judge.by_phone;
  const fresh = misses(chats, calls, now, cfg, { byPhone }).filter((m) => !seen.get(seenKey(ctx, m)));
  const out: WatchResult[] = [];
  for (const m of fresh) {
    const r = await open(ctx, m);
    if (r) out.push(r);
  }
  return out;
}

async function open(ctx: Ctx, m: Miss): Promise<WatchResult | null> {
  const cfg = ctx.nod.watch;
  const stay = knownJudgeStay(ctx, m.phone);
  if (m.why === "needs_info_no_number" && !stay) return null;
  const r = await requestAction(ctx, {
    type: "human_request",
    reason: cfg.reason,
    phone: m.phone,
    guest_text: m.text,
    ask_en: fill(cfg.ask_en, { text: m.text }),
    tried: fill(cfg.tried, { why: cfg.why[m.why] }),
    ...(stay ? { booking_code: stay.code } : { room: cfg.unknown_room }),
  });
  const body = r.body as { result?: unknown; escalation_id?: unknown };
  const id = typeof body.escalation_id === "string" ? body.escalation_id : null;
  const result = typeof body.result === "string" ? body.result : `http_${r.status}`;
  ctx.db
    .prepare("INSERT OR IGNORE INTO watch_seen (key, at, why, escalation_id, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(seenKey(ctx, m), m.at, m.why, id, ctx.now().toISOString());
  ctx.log.append({ kind: "watch.missed", booking_code: stay?.code ?? null, ref: id, data: { why: m.why, result } });
  return { why: m.why, escalation_id: id, result };
}

const slot = globalThis as typeof globalThis & { __nodWatch?: ReturnType<typeof setInterval> };

/** Start the monitor once when watch.enabled is on. Tests call tickWatch. */
export function startWatch(ctx: Ctx) {
  if (slot.__nodWatch || !ctx.nod.watch.enabled) return;
  const run = () => void tickWatch(ctx).catch((e) => ctx.log.append({ kind: "watch.tick_failed", data: { error: e instanceof Error ? e.message : String(e) } }));
  slot.__nodWatch = setInterval(run, ctx.nod.watch.poll_s * 1000);
  slot.__nodWatch.unref?.();
}
