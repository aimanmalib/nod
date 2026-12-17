import { minuteMs } from "@/src/escalation/sla";
import type { Escalation } from "@/src/escalation/store";
import type { Ctx } from "@/src/kipps/desk";
import { sendDue, templateFor } from "@/src/followup/ask";
import { tickFixChecks } from "@/src/fixcheck/runner";

// When and how the satisfaction question goes out (PRD §3.2 G-c, D-N18). A request that closes schedules one question
// csat.delay_min later (judge mode's fast clock shortens the minute like the ladder's). A timer in the server process sends
// what is due through the template nod_csat_<lang>; the due time lives in the database, so the first tick after a restart sends
// what came due while the server was down. Only the guest who started the chat is asked, and only while their number is in
// memory (D-N11): without it the question is skipped, never sent to a guessed number.

type Nod = Ctx["nod"];

/** nod_csat_<lang> for a language with its own template, else the fallback language's. */
export const csatTemplate = (nod: Nod, lang: string | undefined) => templateFor(nod.csat.template, nod.csat.template_langs, nod.kipps.template_lang_fallback, lang);

/** Call in the transaction that closes the request. */
export function scheduleCsat(ctx: Ctx, esc: Escalation): boolean {
  if (esc.state !== "closed") return false;
  const due = new Date(ctx.now().getTime() + ctx.nod.csat.delay_min * minuteMs(esc.fast_clock, ctx.nod)).toISOString();
  return ctx.csat.schedule({ escalation_id: esc.id, booking_code: esc.booking_code, guest_lang: esc.guest_lang, due_at: due });
}

/** Send every question that is due. Returns the ids it handled. */
export const tickCsat = (ctx: Ctx): Promise<string[]> => sendDue(ctx, ctx.csat, (lang) => csatTemplate(ctx.nod, lang));

const slot = globalThis as typeof globalThis & { __nodCsat?: ReturnType<typeof setInterval> };

/** Start the server's timer for the guest questions (CSAT and the fix check) once; the first tick runs now. Tests call the ticks. */
export function startCsat(ctx: Ctx) {
  if (slot.__nodCsat) return;
  const fail = (kind: string) => (e: unknown) => ctx.log.append({ kind, data: { error: e instanceof Error ? e.message : String(e) } });
  const run = () => {
    void tickCsat(ctx).catch(fail("csat.tick_failed"));
    void tickFixChecks(ctx).catch(fail("fixcheck.tick_failed"));
  };
  run();
  slot.__nodCsat = setInterval(run, ctx.nod.sla.tick_ms);
  slot.__nodCsat.unref?.();
}
