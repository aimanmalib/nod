import { oneLine } from "@/src/escalation/card";
import { digits } from "../managers";
import type { Ctx } from "../desk";
import { cardFor, cardInput } from "../cards";
import { codeFor } from "@/src/escalation/reply-code";
import { isWaiting } from "@/src/escalation/machine";
import { isSpentTest } from "@/src/escalation/spent";
import { fill } from "../texts";
import { ok, text, type Fn, type Input } from "./shape";

// manager_inbox(phone): the pull path for decision cards (JG4, D36). A manager in state/managers.json who writes to the bot gets
// the requests waiting for a decision in the same chat, each with a decision link signed for them. It needs no approved template
// and no message the manager did not start. Anyone else gets `not_manager` and nothing about other guests: the agent carries on
// with them as a guest. Whether the agent can pass the sender's number at all is spike S1 (function_calls.sender, s1:read).

/** The class of the number the agent passed, for spike S1: never the number itself. */
export function senderClass(ctx: Ctx, input: Input | null) {
  const phone = text(input?.phone);
  return !phone ? "none" : ctx.managers.isManager(phone) ? "manager" : "other";
}

export const managerInbox: Fn = (ctx, input) => {
  const phone = text(input.phone);
  if (!phone) return ok({ result: "no_phone" });
  const m = ctx.managers.list.find((x) => digits(x.phone) === digits(phone));
  if (!m) return ok({ result: "not_manager" });
  const cfg = ctx.nod.manager_inbox;
  // On 23 December five old judge-mode requests filled the list and hid the guest who was waiting (D153): those that ended
  // unanswered leave it as they leave the board, and requests still on the clock come before those that ran out.
  const open = ctx.store.decidable().filter((e) => !isSpentTest(e, ctx.now().getTime(), ctx.nod.board.judge_unanswered_after_min));
  const waiting = [...open.filter((e) => isWaiting(e.state)), ...open.filter((e) => !isWaiting(e.state))];
  if (!waiting.length) return ok({ result: "none", count: 0, total: 0, reply: cfg.none });
  const shown = waiting.slice(0, cfg.max_cards);
  // Kipps passes the sender's number through the agent, so an agent talked into another number lists that manager's requests.
  // With links false such a list decides nothing: no link and no code (T18, D139).
  const words = cfg.links ? cfg : cfg.without_links;
  const lines = shown.map((esc) => {
    const c = cardInput(ctx, esc, "");
    if (!cfg.links) return oneLine(fill(words.line, { need: c.need, guest: c.guest, room: c.room, ask: c.ask }));
    const { link } = cardFor(ctx, esc, m.id);
    const code = codeFor(esc, { secret: ctx.secret, digits: ctx.nod.decide_reply.code_digits, ttlMin: ctx.nod.links.ttl_min });
    return oneLine(fill(words.line, { need: c.need, guest: c.guest, room: c.room, ask: c.ask, link, code }));
  });
  const more = waiting.length - shown.length;
  ctx.log.append({ kind: "kipps.inbox_read", data: { manager: m.id, listed: shown.length, waiting: waiting.length } });
  const reply = [fill(words.head, { count: shown.length, total: waiting.length }), ...lines, ...(more > 0 ? [fill(cfg.more, { more })] : [])].join("\n");
  return ok({ result: "listed", count: shown.length, total: waiting.length, escalation_ids: shown.map((e) => e.id), reply });
};
