import { describe, expect, test } from "vitest";
import { nodSchema } from "@/src/config/schema";
import { decideByLink } from "@/src/escalation/decide";
import { signLink } from "@/src/escalation/links";
import { STATES } from "@/src/escalation/machine";
import type { Escalation } from "@/src/escalation/store";
import { pickMember, stageOf } from "@/src/kipps/contacts-stage";
import { runFunction } from "@/src/kipps/functions";
import { kipps } from "./contacts-fake";
import { CONTACTS, ENV, GUEST, PRIMARY, settle } from "./kipps-fixture";

// The contact's stage and assignee (D32, KJ12) against the fake Kipps. The stage map is the frozen CONTACTS config, so the
// expected stages below are written out: a change to the map in the code path (not the config) turns these red.

const esc = (p: Partial<Escalation>): Escalation =>
  ({ id: "esc_t", type: "refund", state: "sent", outcome: null, choice: null, booking_code: "NOD-0001", guest_lang: "en", ...p }) as Escalation;

const ask = { type: "late_checkout", until_time: "14:00", guest_lang: "en", booking_code: "NOD-0001", ask_en: "late checkout", tried: "none", phone: GUEST };

const move = { type: "room_move", reason: "noise", desired_room_type: "deluxe", booking_code: "NOD-0002" };

async function escalate(k: ReturnType<typeof kipps>, over: Record<string, unknown> = {}) {
  const r = await runFunction(k.ctx, "request_action", { ...ask, ...over });
  expect(r.body.result).toBe("sent_to_manager");
  await r.later?.();
  return String(r.body.escalation_id);
}

async function decide(k: ReturnType<typeof kipps>, id: string) {
  const token = signLink({ escalation_id: id, manager_id: PRIMARY.id }, { secret: ENV.NOD_LINK_SECRET!, ttlMin: 120, now: k.ctx.now() }).token;
  const r = decideByLink(k.ctx, token, { outcome: "approved" });
  if (!r.ok) throw new Error(r.error);
  await r.later();
  await settle();
}

const contactWrites = (k: ReturnType<typeof kipps>) =>
  k.calls.filter((c) => (c.method === "POST" || c.method === "PATCH") && c.url.includes("/c/contacts/")).map((c) => c.body as Record<string, unknown>);

describe("stage by request state", () => {
  test("every state has its stage; an expiry that stays with a person is in_progress", () => {
    const want: Record<(typeof STATES)[number], string> = {
      draft: "in_progress",
      incomplete: "in_progress",
      sent: "waiting_manager",
      reminded: "waiting_manager",
      backup: "waiting_manager",
      voice: "waiting_manager",
      decided: "decided",
      executed: "decided",
      closed: "closed",
      expired: "closed",
    };
    for (const state of STATES) expect(stageOf(CONTACTS, esc({ state })), state).toBe(want[state]);
    expect(stageOf(CONTACTS, esc({ state: "expired", outcome: "stay_open_with_person" }))).toBe("in_progress");
  });

  test("the map is config: a stage that is not an option, or a state without a stage, does not load", () => {
    const schema = nodSchema.shape.kipps.shape.contacts;
    expect(schema.safeParse(CONTACTS).success).toBe(true);
    expect(schema.safeParse({ ...CONTACTS, stage: { ...CONTACTS.stage, lookup: "brand_new" } }).success).toBe(false);
    const { sent: _sent, ...noSent } = CONTACTS.stage.by_state;
    expect(schema.safeParse({ ...CONTACTS, stage: { ...CONTACTS.stage, by_state: noSent } }).success).toBe(false);
    expect(schema.safeParse({ ...CONTACTS, assignee: { ...CONTACTS.assignee, on_stages: ["nobody"] } }).success).toBe(false);
  });
});

describe("every step writes the stage on one contact", () => {
  test("lookup new → escalated waiting_manager → decided closed; tags kept on each PATCH", async () => {
    const k = kipps({ members: [{ id: 41, name: "Duty Desk" }] });
    const found = await runFunction(k.ctx, "lookup_booking", { booking_code: "NOD-0001", last_name: "Alpha", guest_lang: "en", phone: GUEST });
    await found.later?.();
    expect(k.contacts[0].custom_fields.stage).toBe("new");
    k.contacts[0].tags = ["vip"];
    const id = await escalate(k);
    expect(k.contacts[0].custom_fields.stage).toBe("waiting_manager");
    await decide(k, id);
    expect(k.contacts).toHaveLength(1);
    expect(k.contacts[0].custom_fields).toMatchObject({ stage: "closed", request_status: "approved", room: "101" });
    expect(k.contacts[0].tags).toEqual(["vip", "nod:late_checkout:approved"]);
    const stages = contactWrites(k).map((b) => (b.custom_fields as Record<string, unknown>).stage);
    expect(stages[0]).toBe("new");
    expect(stages.at(-1)).toBe("closed");
    expect(stages).toContain("waiting_manager");
  });

  test("a ladder step writes the stage of the state it leads to", async () => {
    const k = kipps();
    const id = await escalate(k);
    k.clock.t += 60 * 60 * 1000;
    k.ctx.sla.tick();
    await settle();
    await settle();
    const now = k.ctx.store.get(id)!;
    expect(now.state).not.toBe("sent");
    expect(k.contacts[0].custom_fields.stage).toBe(stageOf(CONTACTS, now));
  });
});

describe("assignee while a manager is asked", () => {
  test("set on escalation from the org member list (read once); never on lookup or on the decision", async () => {
    const k = kipps({ members: [{ id: 41, name: "Duty Desk" }, { id: 42, name: "Owner" }] });
    const found = await runFunction(k.ctx, "lookup_booking", { booking_code: "NOD-0001", last_name: "Alpha", guest_lang: "en", phone: GUEST });
    await found.later?.();
    expect(contactWrites(k)[0]).not.toHaveProperty("assignee");
    const id = await escalate(k);
    expect(k.contacts[0].assignee).toBe(41);
    await decide(k, id);
    const writes = contactWrites(k);
    expect(writes.filter((b) => "assignee" in b).map((b) => (b.custom_fields as Record<string, unknown>).stage)).toEqual(["waiting_manager"]);
    await escalate(k, move);
    expect(k.api().filter((x) => x === "GET /c/assignees/")).toHaveLength(1);
    expect(k.events("kipps.contact_saved").filter((e) => e.data?.assignee === "set")).toHaveLength(2);
  });

  test("a named member is picked by name; no such member = no assignee and the save says no_member", async () => {
    expect(pickMember({ ...CONTACTS, assignee: { ...CONTACTS.assignee, member: "owner" } }, { results: [{ id: 41, name: "Duty Desk" }, { id: "u-42", name: "Owner" }] })).toEqual({ ok: true, id: "u-42" });
    const k = kipps({ members: [] });
    await escalate(k);
    expect(k.contacts[0]).not.toHaveProperty("assignee");
    expect(k.contacts[0].custom_fields.stage).toBe("waiting_manager");
    expect(k.events("kipps.contact_saved").at(-1)?.data).toMatchObject({ assignee: "no_member" });
  });

  test("a refused member list: the contact is still saved, and the next escalation asks again", async () => {
    let refuse = true;
    const k = kipps({ members: [{ id: 41, name: "Duty Desk" }], fail: (c) => (refuse && c.url.includes("/c/assignees/") ? 503 : null) });
    await escalate(k);
    expect(k.events("kipps.contact_saved").at(-1)?.data).toMatchObject({ assignee: "unavailable" });
    expect(k.contacts[0].custom_fields.stage).toBe("waiting_manager");
    refuse = false;
    await escalate(k, move);
    expect(k.contacts[0].assignee).toBe(41);
  });
});
