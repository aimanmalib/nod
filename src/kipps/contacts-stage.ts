import { isWaiting, STAYS_OPEN } from "@/src/escalation/machine";
import type { Escalation } from "@/src/escalation/store";
import type { Use } from "./budget";
import { rows, type ContactsConfig } from "./contacts-api";
import type { Ctx } from "./desk";

// The contact's `stage` and assignee (D32, KJ12). Kipps lets the org filter and sort contacts on a single_select field,
// so the guest's contact says where the request is: new (stay found) → in_progress → waiting_manager → decided → closed,
// or reopened (a request sent back by the guest, D34). The map from request state to stage is config (kipps.contacts.stage); the server only looks it up.
// While a manager is being asked the contact also gets an assignee: an org member from the Kipps assignee list, fetched
// once per process and kept. No member (or the list is refused) = the assignee is left alone and the save says why.

/** The stage for a request: by its state, except an expiry that leaves the request with a person. */
export function stageOf(cfg: ContactsConfig, esc: Escalation): string {
  if (esc.state === "expired" && STAYS_OPEN.test(esc.outcome ?? "")) return cfg.stage.stays_open;
  const stage = cfg.stage.by_state[esc.state];
  // A reopened request (src/followup/reopen.ts) reads `reopened` until a manager decides it again.
  return esc.fields?.reopened_from && isWaiting(esc.state) ? cfg.stage.reopened : stage;
}

/** Does this stage carry an assignee? */
export const wantsAssignee = (cfg: ContactsConfig, stage: string) => cfg.assignee.on_stages.includes(stage);

export type Assignee = { ok: true; id: string | number } | { ok: false; reason: "no_member" | "unavailable" };

const members = new WeakMap<Ctx, Assignee>();

/** The org member to assign: `member` by name (any case), or the first one Kipps lists when `member` is empty. */
export function pickMember(cfg: ContactsConfig, data: unknown): Assignee {
  const want = cfg.assignee.member.trim().toLowerCase();
  const list = rows(data).filter((m) => typeof m.id === "string" || typeof m.id === "number");
  const hit = want ? list.find((m) => typeof m.name === "string" && m.name.trim().toLowerCase() === want) : list[0];
  return hit ? { ok: true, id: hit.id as string | number } : { ok: false, reason: "no_member" };
}

/** The assignee id, read once per process; a refused list is not kept, so the next escalation asks again. */
export async function assigneeFor(ctx: Ctx, use: Use): Promise<Assignee> {
  const known = members.get(ctx);
  if (known) return known;
  const cfg = ctx.nod.kipps.contacts;
  const r = await ctx.client.request("GET", cfg.paths.assignees, use);
  if (!r.ok) return { ok: false, reason: "unavailable" };
  const picked = pickMember(cfg, r.data);
  members.set(ctx, picked);
  return picked;
}
