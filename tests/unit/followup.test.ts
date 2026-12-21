import { describe, expect, test } from "vitest";
import { ladderFor } from "@/src/escalation/sla";
import { dueSteps } from "@/src/followup/runner";
import { runFunction } from "@/src/kipps/functions";
import { BACKUP, deskCtx, GUEST, PRIMARY, settle } from "./kipps-fixture";

// The n8n hand-off (D-N16): with sla.runner "n8n" the ladder still fires from the same table, but its messages wait in the
// outbox for GET /api/followup/due instead of going to Kipps. Ladder minutes come from the live config.

type Runner = "server" | "n8n";

async function runLadder(runner: Runner, o: { voice?: boolean; route?: string } = {}) {
  const d = deskCtx();
  d.ctx.nod = { ...d.ctx.nod, sla: { ...d.ctx.nod.sla, runner, voice_enabled: o.voice ?? d.ctx.nod.sla.voice_enabled }, kipps: { ...d.ctx.nod.kipps, voice: { ...d.ctx.nod.kipps.voice, route: o.route ?? d.ctx.nod.kipps.voice.route } } };
  const r = await runFunction(d.ctx, "request_action", {
    type: "refund",
    booking_code: "NOD-0002",
    amount: "2500",
    currency: "INR",
    reason: "tour cancelled",
    ask_en: "Refund the cancelled tour",
    lang: "hi",
    phone: GUEST,
  });
  await r.later?.();
  const esc = d.ctx.store.get(String(r.body.escalation_id))!;
  const ladder = ladderFor(esc.priority, d.ctx.nod.sla);
  const firstCard = d.calls.length;
  const minute = esc.fast_clock ? d.ctx.nod.fast_clock.real_ms_per_minute : 60_000;
  d.clock.t += ladder[ladder.length - 1].at_min * minute;
  const fired = d.ctx.sla.tick();
  await settle();
  return { ...d, esc, ladder, fired, firstCard, ladderCalls: d.calls.slice(firstCard) };
}

const count = (ladder: { action: string }[], a: string) => ladder.filter((s) => s.action === a).length;

describe("follow-up runner", () => {
  test("server runner: the ladder sends to Kipps and the outbox stays empty", async () => {
    const { ctx, ladderCalls, ladder } = await runLadder("server");
    expect(ladderCalls.length).toBeGreaterThan(0);
    expect(ctx.outbox.open(100)).toHaveLength(0);
    expect(ladder.length).toBeGreaterThan(0);
  });

  test("n8n runner: same steps and states, nothing sent from the server, one outbox item per message", async () => {
    const server = await runLadder("server");
    const n8n = await runLadder("n8n");
    expect(n8n.fired.map((f) => [f.action, f.state])).toEqual(server.fired.map((f) => [f.action, f.state]));
    expect(n8n.firstCard).toBe(server.firstCard); // the first card still leaves from the server
    expect(n8n.ladderCalls.filter((c) => c.url.endsWith(n8n.ctx.nod.kipps.paths.send_template))).toHaveLength(0);

    const items = n8n.ctx.outbox.open(100);
    expect(items).toHaveLength(server.ladderCalls.filter((c) => c.url.endsWith(server.ctx.nod.kipps.paths.send_template)).length);
    const l = n8n.ladder;
    const by = (kind: string, id: string) => items.filter((i) => i.recipient.kind === kind && i.recipient.id === id);
    expect(by("manager", PRIMARY.id)).toHaveLength(count(l, "remind_primary"));
    expect(by("manager", BACKUP.id)).toHaveLength(count(l, "notify_backup"));
    expect(by("guest", n8n.esc.id)).toHaveLength(count(l, "update_guest") + count(l, "expire"));
    expect(JSON.stringify(items)).not.toContain(GUEST.slice(-6)); // no number stored (D-N11)
    expect(n8n.ctx.log.list().filter((e) => e.kind === "followup.queued")).toHaveLength(items.length);
  });

  test("due steps carry the number and the exact template the server would have sent", async () => {
    const server = await runLadder("server");
    const n8n = await runLadder("n8n");
    const due = dueSteps(n8n.ctx);
    const sent = server.ladderCalls.filter((c) => c.url.endsWith(server.ctx.nod.kipps.paths.send_template)).map((c) => c.body);
    expect(due.map((s) => [s.to, s.template_name, s.parameters.body.length])).toEqual(sent.map((b) => [b.to, b.template_name, b.parameters.body.length]));
    // Guest updates are [escalation id, text]: the ids differ between the two runs, the texts must not.
    const guestDue = due.filter((s) => s.to === GUEST).map((s) => s.parameters.body);
    expect(guestDue.every((b) => b[0] === n8n.esc.id)).toBe(true);
    expect(guestDue.map((b) => b[1])).toEqual(sent.filter((b) => b.to === GUEST).map((b) => b.parameters.body[1]));
  });

  test("ack: sent once leaves the due list; a second ack changes nothing; an unknown id is not found", async () => {
    const { ctx } = await runLadder("n8n");
    const [first, ...rest] = dueSteps(ctx);
    const a = ctx.outbox.ack(first.id, true);
    expect(a).toMatchObject({ ok: true, already: false, item: { ack_status: "sent" } });
    const b = ctx.outbox.ack(first.id, false, "late duplicate");
    expect(b).toMatchObject({ ok: true, already: true, item: { ack_status: "sent", ack_detail: null } });
    expect(ctx.log.list().filter((e) => e.kind === "followup.sent" || e.kind === "followup.failed")).toHaveLength(1);
    expect(dueSteps(ctx).map((s) => s.id)).toEqual(rest.map((s) => s.id));
    expect(ctx.outbox.ack("fu_aaaaaaaaaaaaaaaa", true)).toEqual({ ok: false, error: "not_found" });
  });

  test("a guest number gone after a restart closes the guest's steps as failed instead of handing them out", async () => {
    const { ctx, esc } = await runLadder("n8n");
    ctx.phones.delete(esc.id);
    const due = dueSteps(ctx);
    expect(due.every((s) => s.to !== GUEST)).toBe(true);
    const failed = ctx.log.list().filter((e) => e.kind === "followup.failed");
    expect(failed.length).toBeGreaterThan(0);
    expect(failed.every((e) => (e.data as { detail?: string }).detail === "recipient_gone")).toBe(true);
  });

  test("voice step: a call item to the primary manager only when voice is on", async () => {
    const off = await runLadder("n8n", { voice: false });
    expect(off.ctx.outbox.open(100).filter((i) => i.kind === "call")).toHaveLength(0);
    const web = await runLadder("n8n", { voice: true, route: "web_call" });
    expect(web.ctx.outbox.open(100).filter((i) => i.kind === "call")).toHaveLength(0);
    const on = await runLadder("n8n", { voice: true, route: "phone_call" });
    const calls = on.ctx.outbox.open(100).filter((i) => i.kind === "call");
    expect(calls).toHaveLength(count(on.ladder, "voice_call"));
    expect(calls.every((i) => i.recipient.kind === "manager" && i.recipient.id === PRIMARY.id)).toBe(true);
  });
});
