import { buildCard, needLabel, oneLine, type Card, type CardInput } from "@/src/escalation/card";
import { linkUrl, signLink } from "@/src/escalation/links";
import type { Escalation } from "@/src/escalation/store";
import { maskPhones } from "@/src/events/mask";
import type { CallResult, Template } from "./client";
import type { Ctx } from "./desk";
import type { Manager } from "./managers";
import { fill, textsFor, type Vars } from "./texts";

// The manager's decision card for one escalation (PRD §5.4): the eight template slots, each with a link signed for the
// manager who receives it. What the policy engine said is kept on the escalation (`decision`), so the reminder and the
// backup page rebuild the same card later with a fresh link. Cards are in English (the manager template is `_en`).

/** What request_action stores on the escalation for later cards. */
export type CardMemo = { reason: string; policy: string; suggest?: string };

const words = (id: string) => id.replace(/_/g, " ");
const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));

/** Who the link is signed for when no manager number is known: the judge's own chat (D-N13). */
export const CHAT = "chat";

/** Is this a judge-mode sandbox booking (fast clock, link in chat, D-N13)? */
export const isJudge = (ctx: Ctx, code: string | null | undefined) => Boolean(code && code.startsWith(ctx.nod.judge.code_prefix));

/** The agent's English line without links or numbers, at most `max` characters; empty when it is only the guest's own text. */
export function agentLine(esc: Escalation, max: number): string {
  const plain = (s: string) => oneLine(s).toLowerCase();
  if (!esc.ask_en || plain(esc.ask_en) === plain(esc.guest_text)) return "";
  const ask = oneLine(maskPhones(esc.ask_en).replace(/(https?:\/\/|www\.)\S+/gi, ""));
  return ask.length > max ? `${ask.slice(0, max - 1).trimEnd()}…` : ask;
}

/** The step name of the first card, sent right after request_action answers. */
export const FIRST = "card";

export function cardInput(ctx: Ctx, esc: Escalation, link: string): CardInput {
  const memo = esc.decision as Partial<CardMemo>;
  const b = esc.booking_code ? ctx.pms.booking(esc.booking_code) : undefined;
  const en = textsFor(ctx.langs, "en", ctx.nod.kipps.template_lang_fallback).t;
  const offer = memo.suggest ? en.offer[memo.suggest] : undefined;
  const urgent = ctx.policy.escalation.types[esc.type as keyof typeof ctx.policy.escalation.types]?.assign_human_now === true;
  return {
    // A request the guest sent back (src/followup/reopen.ts, D34) says so in the card's first slot.
    need: esc.fields.reopened_from ? fill(ctx.nod.reopen.need, { need: needLabel(esc.priority, esc.type) }) : needLabel(esc.priority, esc.type),
    guest: b ? `${b.last_name} (${b.code})` : str(esc.fields.guest_name) || (urgent ? ctx.nod.card.unknown_guest : ""),
    room: b?.room ?? (str(esc.fields.room ?? esc.fields.location) || (urgent ? ctx.nod.card.unknown_room : "")),
    ask: esc.ask_en || esc.guest_text || (urgent ? str(esc.fields.issue ?? esc.fields.reason) : ""),
    tried: esc.tried || (memo.reason ? words(memo.reason) : ""),
    policy: str(memo.policy),
    suggested: offer ? fill(offer, esc.fields as Vars) : ctx.nod.card.no_suggestion,
    link,
  };
}

/** A link for one manager (or the judge's chat) and the card that carries it. */
export function cardFor(ctx: Ctx, esc: Escalation, managerId: string): { card: Card; link: string } {
  const { token } = signLink({ escalation_id: esc.id, manager_id: managerId }, { secret: ctx.secret, ttlMin: ctx.nod.links.ttl_min, now: ctx.now() });
  const link = linkUrl(ctx.origin, ctx.nod.links.path, token);
  return { card: buildCard(cardInput(ctx, esc, link), ctx.nod.card), link };
}

/** The short card's link token rides in its URL button (Meta component `button` / `url`, index 0). */
export function withButton(t: Template, token: string | undefined): Template {
  if (!token) return t;
  return { ...t, template_components: [{ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: token }] }] };
}

/** Which credit use a live send counts against (config/budget.json guard): judge WhatsApp unless the env says otherwise. */
export const creditUse = (env: NodeJS.ProcessEnv = process.env) => env.NOD_CREDIT_USE || "judge_whatsapp";

/**
 * Send the card to one manager. When Kipps refuses after every attempt (or the budget guard stops it), the request falls
 * back to a handover: check_status then tells the agent to hand the chat to a person.
 */
export async function deliverCard(ctx: Ctx, esc: Escalation, m: Manager, step: string): Promise<CallResult> {
  const { card } = cardFor(ctx, esc, m.id);
  if (!card.ok) {
    ctx.log.append({ kind: step === FIRST ? "kipps.handover" : "kipps.send_failed", booking_code: esc.booking_code, ref: esc.id, data: { reason: "card_incomplete", step } });
    return { ok: false, reason: "rejected", attempts: 0 };
  }
  const r = await ctx.client.sendTemplate(withButton({ to: m.phone, template_name: card.template, parameters: { body: card.params } }, card.button), creditUse());
  ctx.log.append(
    r.ok
      ? { kind: "kipps.card_sent", booking_code: esc.booking_code, ref: esc.id, data: { manager: m.id, step, attempts: r.attempts, words: card.words } }
      : {
          // Only the first card decides the handover; a failed reminder leaves the request with the manager who has the card.
          kind: step === FIRST ? "kipps.handover" : "kipps.send_failed",
          booking_code: esc.booking_code,
          ref: esc.id,
          data: { manager: m.id, step, reason: r.reason, attempts: r.attempts },
        },
  );
  return r;
}
