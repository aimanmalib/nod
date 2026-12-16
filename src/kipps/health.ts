import type { Ctx } from "./desk";

// What /api/health reports: is the desk up, can it read its data, is Kipps configured, how many requests wait. No secrets,
// no numbers, no guest data.

export function health(ctx: Ctx) {
  const db = Boolean(ctx.db.prepare("SELECT 1 AS ok").get());
  const waiting = (ctx.db.prepare("SELECT COUNT(*) AS n FROM escalations WHERE state IN ('sent', 'reminded', 'backup', 'voice')").get() as { n: number }).n;
  const reading = ctx.guard.reading;
  return {
    ok: db,
    db,
    property: ctx.policy.property.id,
    kipps: { configured: ctx.client.configured, auth: ctx.client.auth ?? null, balance: reading?.balance ?? null },
    managers: ctx.managers.list.length,
    waiting,
  };
}
