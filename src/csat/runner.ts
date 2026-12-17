import { minuteMs } from "@/src/escalation/sla";
import type { Escalation } from "@/src/escalation/store";
import { creditUse } from "@/src/kipps/cards";
import type { Ctx } from "@/src/kipps/desk";

// When and how the satisfaction question goes out (PRD §3.2 G-c, D-N18). A request that closes schedules one question
// csat.delay_min later (judge mode's fast clock shortens the minute like the ladder's). A timer in the server process sends
// what is due through the template nod_csat_<lang>; the due time lives in the database, so the first tick after a restart sends
// what came due while the server was down. Only the guest who started the chat is asked, and only while their number is in
// memory (D-N11): without it the question is skipped, never sent to a guessed number.

type Nod = Ctx["nod"];

/** nod_csat_<lang> for a language with its own template, else the fallback language's. */
export const csatTemplate = (nod: Nod, lang: string | undefined) =>
  nod.csat.template.replace("{lang}", lang && nod.csat.template_langs.includes(lang) ? lang : nod.kipps.template_lang_fallback);

/** Call in the transaction that closes the request. */
export function scheduleCsat(ctx: Ctx, esc: Escalation): boolean {
  if (esc.state !== "closed") return false;
  const due = new Date(ctx.now().getTime() + ctx.nod.csat.delay_min * minuteMs(esc.fast_clock, ctx.nod)).toISOString();
  return ctx.csat.schedule({ escalation_id: esc.id, booking_code: esc.booking_code, guest_lang: esc.guest_lang, due_at: due });
}

/** Send every question that is due. Returns the ids it handled. */
export async function tickCsat(ctx: Ctx): Promise<string[]> {
  const done: string[] = [];
  for (const s of ctx.csat.due()) {
    if (!ctx.csat.claim(s.escalation_id)) continue;
    done.push(s.escalation_id);
    const to = ctx.phones.get(s.escalation_id);
    if (!to) {
      ctx.csat.finish(s.escalation_id, "skipped", "no_contact");
      continue;
    }
    const template_name = csatTemplate(ctx.nod, s.guest_lang);
    try {
      const r = await ctx.client.sendTemplate({ to, template_name, parameters: { body: [s.escalation_id] } }, creditUse());
      ctx.csat.finish(s.escalation_id, r.ok ? "sent" : "failed", r.ok ? template_name : r.reason);
    } catch (e) {
      ctx.csat.finish(s.escalation_id, "failed", e instanceof Error ? e.message : String(e));
    }
  }
  return done;
}

const slot = globalThis as typeof globalThis & { __nodCsat?: ReturnType<typeof setInterval> };

/** Start the server's CSAT timer once (the first tick runs now). Tests call tickCsat directly. */
export function startCsat(ctx: Ctx) {
  if (slot.__nodCsat) return;
  const run = () => void tickCsat(ctx).catch((e: unknown) => ctx.log.append({ kind: "csat.tick_failed", data: { error: e instanceof Error ? e.message : String(e) } }));
  run();
  slot.__nodCsat = setInterval(run, ctx.nod.sla.tick_ms);
  slot.__nodCsat.unref?.();
}
