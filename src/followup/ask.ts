import { creditUse } from "@/src/kipps/cards";
import type { Ctx } from "@/src/kipps/desk";
import type { Question, QuestionStore } from "./questions";

// Send every follow-up question that is due (./questions.ts): claim it, look the guest's number up in memory (D-N11; none =
// skipped, never a guessed number), send the template with the request id as {{1}}, and record what Kipps said. The due time
// lives in the database, so the first tick after a restart sends what came due while the server was down, once.

export async function sendDue<Q extends Question>(ctx: Ctx, store: QuestionStore<Q>, template: (lang: string) => string): Promise<string[]> {
  const done: string[] = [];
  for (const q of store.due()) {
    if (!store.claim(q.escalation_id)) continue;
    done.push(q.escalation_id);
    const to = ctx.phones.get(q.escalation_id);
    if (!to) {
      store.finish(q.escalation_id, "skipped", "no_contact");
      continue;
    }
    const template_name = template(q.guest_lang);
    try {
      const r = await ctx.client.sendTemplate({ to, template_name, parameters: { body: [q.escalation_id] } }, creditUse());
      store.finish(q.escalation_id, r.ok ? "sent" : "failed", r.ok ? template_name : r.reason);
    } catch (e) {
      store.finish(q.escalation_id, "failed", e instanceof Error ? e.message : String(e));
    }
  }
  return done;
}

/** nod_<name>_<lang> for a language with its own template, else the fallback language's. */
export const templateFor = (pattern: string, langs: readonly string[], fallback: string, lang: string | undefined) =>
  pattern.replace("{lang}", lang && langs.includes(lang) ? lang : fallback);
