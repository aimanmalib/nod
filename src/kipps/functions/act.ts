import { bestMatch } from "@/src/learn/match";
import { knownAnswers } from "@/src/learn/store";
import { PmsError } from "@/src/pms/port";
import { amount } from "@/src/policy/rules";
import type { Decision, Request } from "@/src/policy/types";
import type { Ctx } from "../desk";
import { text } from "./shape";

// Doing what the policy engine allowed the desk to do alone, in the mock property system. A change the property system
// refuses at the last moment (the free room was just taken) is not a yes: the request goes to the manager instead.

type Auto = Extract<Decision, { kind: "auto" }>;
type Manager = Extract<Decision, { kind: "manager" }>;

export type Acted = { ok: true; answer?: string } | { ok: false; reason: string };

export function act(ctx: Ctx, req: Request, d: Auto): Acted {
  const f = req.fields;
  const code = text(f.booking_code);
  try {
    switch (req.type) {
      case "late_checkout":
        ctx.pms.setCheckoutTime(code, text(f.until_time));
        return { ok: true };
      case "room_move":
        ctx.pms.moveRoom(code, String(d.detail?.room), text(f.reason));
        return { ok: true };
      case "fee_waiver":
        ctx.pms.recordWaiver(code, text(f.fee), amount(f.amount));
        return { ok: true };
      case "unknown_question": {
        const m = bestMatch(text(f.question_en), text(f.topic) || undefined, knownAnswers(ctx.policy.property.faq, ctx.learn), ctx.nod.learn);
        return m ? { ok: true, answer: m.answer_en } : { ok: false, reason: "no_answer" };
      }
      default:
        // pickup, early check-in: nothing to change in the mock property system; the event is the record.
        ctx.log.append({ kind: `desk.${req.type}_confirmed`, booking_code: code || null, data: { ...(d.detail ?? {}) } });
        return { ok: true };
    }
  } catch (e) {
    if (e instanceof PmsError) return { ok: false, reason: `pms_${e.code}` };
    throw e;
  }
}

/** An allowed request the property system refused: the manager decides, with the engine's clause and the type's offers. */
export function toManager(ctx: Ctx, d: Auto, reason: string): Manager {
  return {
    kind: "manager",
    type: d.type,
    reason,
    clause: d.clause,
    priority: d.priority,
    hint: "sent_to_manager",
    offers: ctx.policy.escalation.types[d.type].offers,
    assign_human_now: false,
  };
}
