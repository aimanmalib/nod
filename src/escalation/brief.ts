import type { Ctx } from "@/src/kipps/desk";
import { statusReply } from "@/src/kipps/functions/status";
import { fill, textsFor, type Vars } from "@/src/kipps/texts";
import { optionsFor } from "./decide";
import { CHAT, isJudge } from "@/src/kipps/cards";
import { BY_VOICE, callOffered } from "@/src/kipps/voice-web";
import { verifyLink } from "./links";
import { isDecidable } from "./machine";
import { ladderFor } from "./sla";
import type { Escalation } from "./store";

// What the decision page /d/<token> shows (PRD §5.4), read without changing anything: opening the link (or a chat app's
// preview fetching it) never uses it up. Offer and reason labels come from config/lang/<locale>.json, the same files the guest's
// words come from, so the manager reads exactly what the guest will be told. The card's own sentences stay English (D-N10).

export type Option = { id: string; label: string };

export type Brief = {
  id: string;
  type: string;
  priority: string;
  booking_code: string | null;
  guest: string;
  room: string;
  guest_text: string;
  guest_lang: string;
  ask_en: string;
  tried: string;
  policy: string;
  suggest: Option | null;
  offers: Option[];
  reasons: Option[];
  answer: boolean;
  /** The SLA ladder: when the guest started waiting, and the next step with its due time (null once none is left). */
  sent_at: string | null;
  next: { action: string; due_at: string } | null;
  link_until: string;
  decided: { outcome: string; choice: Option | null; at: string; by: string; by_voice: boolean } | null;
  /** The manager may answer this request on a call from this page (src/kipps/voice-web.ts). */
  call: boolean;
  /** Closed without a manager's decision (the ladder's last step). */
  lapsed: boolean;
  /** What the guest is told now, from the guest's language file, and that file's language (Hinglish reads the fallback). */
  reply: string;
  reply_lang: string;
  /** A judge-mode request: the code to ask about in the guest's chat (the page's way back to it). Null for everyone else. */
  chat_code: string | null;
};

export type BriefResult = { ok: true; brief: Brief } | { ok: false; reason: "malformed" | "bad_signature" | "expired" | "not_found" };

/** The short booking code, unless check_status would answer it with a newer request of the same stay; then the request's own id. */
function chatCode(ctx: Ctx, esc: Escalation): string | null {
  const code = esc.booking_code;
  if (!code || !isJudge(ctx, code)) return null;
  return ctx.store.latestFor(code)?.id === esc.id ? code : esc.id;
}

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));

export function readBrief(ctx: Ctx, token: string, locale: string): BriefResult {
  const check = verifyLink(token, { secret: ctx.secret, now: ctx.now() });
  if (!check.ok) return { ok: false, reason: check.reason === "used" ? "not_found" : check.reason };
  const esc = ctx.store.get(check.claims.e);
  if (!esc) return { ok: false, reason: "not_found" };

  const { t } = textsFor(ctx.langs, locale, ctx.nod.kipps.template_lang_fallback);
  const { code: replyLang } = textsFor(ctx.langs, esc.guest_lang, ctx.nod.kipps.template_lang_fallback);
  const vars = esc.fields as Vars;
  const label = (id: string): Option => ({ id, label: fill(t.offer[id] ?? t.decline_reason[id] ?? id.replace(/_/g, " "), vars) });
  const o = optionsFor(ctx, esc);
  const b = esc.booking_code ? ctx.pms.booking(esc.booking_code) : undefined;
  const memo = esc.decision as { policy?: string };
  const ladder = ladderFor(esc.priority, ctx.nod.sla);
  const step = ladder[esc.ladder_step];
  const waiting = isDecidable(esc.state, esc.outcome);
  const update = statusReply(ctx, esc);
  const by_voice = str(esc.decided_by).startsWith(BY_VOICE);
  const decider = by_voice ? str(esc.decided_by).slice(BY_VOICE.length) : str(esc.decided_by);
  const by = decider === CHAT ? CHAT : (ctx.managers.list.find((m) => m.id === decider)?.name ?? decider);

  return {
    ok: true,
    brief: {
      id: esc.id,
      type: esc.type,
      priority: esc.priority,
      booking_code: esc.booking_code,
      guest: b ? b.last_name : str(esc.fields.guest_name),
      room: b?.room ?? str(esc.fields.room ?? esc.fields.location),
      guest_text: esc.guest_text,
      guest_lang: esc.guest_lang,
      ask_en: esc.ask_en || str(esc.fields.question_en ?? esc.fields.issue ?? esc.fields.reason),
      tried: esc.tried,
      policy: str(memo.policy),
      suggest: o.suggest ? label(o.suggest) : null,
      offers: o.offers.map(label),
      reasons: o.reasons.map(label),
      answer: o.answer,
      sent_at: esc.sent_at,
      next: waiting && step && esc.next_due_at ? { action: step.action, due_at: esc.next_due_at } : null,
      link_until: new Date(check.claims.x).toISOString(),
      decided:
        esc.decided_at && esc.outcome
          ? { outcome: esc.choice === "answered" ? "answered" : esc.outcome, choice: esc.choice && esc.choice !== "answered" ? label(esc.choice) : null, at: esc.decided_at, by, by_voice }
          : null,
      call: callOffered(ctx, esc),
      lapsed: !waiting && !esc.decided_at,
      // What the guest is told: the notice (nod_request_notice_<lang>, request id only) asks them to reply, and the reply
      // gets this text through check_status (D44).
      reply: waiting ? "" : update,
      reply_lang: replyLang,
      chat_code: chatCode(ctx, esc),
    },
  };
}
