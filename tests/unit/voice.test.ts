import { describe, expect, test } from "vitest";
import type { NodConfig } from "@/src/config/schema";
import { optionsFor } from "@/src/escalation/decide";
import { ladderFor } from "@/src/escalation/sla";
import { runFunction } from "@/src/kipps/functions";
import { callBody, voiceScript } from "@/src/kipps/voice";
import { deskCtx, GUEST, PRIMARY, settle, type Call } from "./kipps-fixture";

// The Kipps Voice Agent call on the ladder's voice_call step (J9, G-v) and the voice_decision function. The voice config is
// frozen here, so an owner's edit of the script, the voicebot or the body keys in config/nod.json turns nothing red.

const VOICE: NodConfig["kipps"]["voice"] = {
  path: "/speech/phone-call/",
  voicebot_id: "voicebot-test",
  credit_use: "voice_call",
  body: { voicebot: "voicebot", to: "to_phone_number", room: "room_name", script: null },
  fixed: { call_origin: "outbound", call_end_status: "started" },
  room: "nod-{id}",
  script: "Hello {manager}. Need {need}. Guest {guest}, room {room}. Asks {ask}. Tried {tried}. Policy {policy}. Suggested {suggested}. Say approve, decline or take over.",
  decisions: { approve: "approved", decline: "declined", take_over: "taken_over" },
  replies: { recorded: "Recorded: {decision}.", ask_again: "Say approve, decline or take over.", closed: "Already closed." },
};

const withVoice = (on: boolean, voice: Partial<NodConfig["kipps"]["voice"]> = {}) => (n: NodConfig): NodConfig => ({
  ...n,
  sla: { ...n.sla, voice_enabled: on, runner: "server" },
  kipps: { ...n.kipps, voice: { ...VOICE, ...voice } },
});

const refund = { type: "refund", booking_code: "NOD-0002", amount: "2500", currency: "INR", reason: "tour cancelled", ask_en: "Refund the cancelled tour", lang: "en" };

const isCall = (c: Call) => c.url.endsWith(VOICE.path);

/** Open a refund request and run the ladder up to `upTo` (the voice step by default). */
async function toStep(d: ReturnType<typeof deskCtx>, upTo = "voice_call", input: Record<string, unknown> = refund) {
  const r = await runFunction(d.ctx, "request_action", { ...input, phone: GUEST });
  await r.later?.();
  const esc = d.ctx.store.get(String(r.body.escalation_id))!;
  const ladder = ladderFor(esc.priority, d.ctx.nod.sla);
  const step = ladder.find((s) => s.action === upTo)!;
  d.clock.t += step.at_min * (esc.fast_clock ? d.ctx.nod.fast_clock.real_ms_per_minute : 60_000);
  d.ctx.sla.tick();
  await settle();
  return { id: esc.id, ladder };
}

const events = (d: ReturnType<typeof deskCtx>, kind: string) => d.ctx.log.list().filter((e) => e.kind === kind);

describe("voice call on the ladder", () => {
  test("voice off: the step is logged as skipped and Kipps is never called", async () => {
    const d = deskCtx({ nod: withVoice(false) });
    const { id } = await toStep(d);
    expect(d.calls.filter(isCall)).toHaveLength(0);
    expect(d.ctx.store.get(id)!.state).not.toBe("voice");
    expect(events(d, "escalation.ladder").some((e) => e.data.action === "voice_call" && e.data.skipped === true)).toBe(true);
  });

  test("voice on: one call to the primary manager with the official node's body, the request waits in state voice", async () => {
    const d = deskCtx({ nod: withVoice(true) });
    const { id } = await toStep(d);
    const calls = d.calls.filter(isCall);
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("POST");
    expect(calls[0].body).toEqual({ voicebot: "voicebot-test", to_phone_number: PRIMARY.phone, room_name: `nod-${id}`, call_origin: "outbound", call_end_status: "started" });
    expect(d.ctx.store.get(id)!.state).toBe("voice");
    const placed = events(d, "voice.call_placed");
    expect(placed).toHaveLength(1);
    expect(placed[0].data).toMatchObject({ manager: PRIMARY.id, script_sent: false });
    expect(JSON.stringify(d.ctx.log.list())).not.toContain(PRIMARY.phone.slice(-6));
  });

  test("the script reads every card slot except the link, and is sent only under a configured key", async () => {
    const d = deskCtx({ nod: withVoice(true) });
    const { id } = await toStep(d, "remind_primary");
    const esc = d.ctx.store.get(id)!;
    const script = voiceScript(d.ctx, esc, PRIMARY.name)!;
    expect(script).toContain(PRIMARY.name);
    expect(script).not.toMatch(/\{\w+\}/);
    expect(script).not.toContain("http");
    d.ctx.nod = { ...d.ctx.nod, kipps: { ...d.ctx.nod.kipps, voice: { ...VOICE, body: { ...VOICE.body, script: "context" } } } };
    expect(callBody(d.ctx, esc, PRIMARY.phone, script).context).toBe(script);
  });

  test("a failed call is logged and the ladder goes on to expire", async () => {
    const d = deskCtx({ nod: withVoice(true), reply: (c) => (isCall(c) ? new Response("down", { status: 500 }) : Response.json({ ok: true })) });
    const { id, ladder } = await toStep(d);
    expect(events(d, "voice.call_failed")[0].data).toMatchObject({ reason: "unavailable", status: 500 });
    const last = ladder[ladder.length - 1];
    if (last.action === "expire") {
      d.clock.t += last.at_min * 60_000;
      d.ctx.sla.tick();
      await settle();
      expect(d.ctx.store.get(id)!.state).toBe("expired");
    }
  });

  test("no voice agent configured, a judge booking, or the credit guard below reserve: no call", async () => {
    const none = deskCtx({ nod: withVoice(true, { voicebot_id: "" }) });
    await toStep(none);
    expect(none.calls.filter(isCall)).toHaveLength(0);
    expect(events(none, "voice.call_skipped")[0].data.reason).toBe("not_configured");

    const judge = deskCtx({ nod: withVoice(true) });
    const j = await runFunction(judge.ctx, "judge_mode", {});
    await toStep(judge, "voice_call", { ...refund, booking_code: j.body.booking_code });
    expect(judge.calls.filter(isCall)).toHaveLength(0);
    expect(events(judge, "voice.call_skipped")[0].data.reason).toBe("judge_chat");

    const poor = deskCtx({ nod: withVoice(true) });
    poor.ctx.guard.record(poor.ctx.guard.floor, "wallet");
    await toStep(poor);
    expect(poor.calls.filter(isCall)).toHaveLength(0);
    expect(events(poor, "voice.call_failed")[0].data.reason).toBe("budget");
  });
});

describe("voice_decision", () => {
  test("gate closed while voice is off", async () => {
    const d = deskCtx({ nod: withVoice(false) });
    const { id } = await toStep(d);
    const r = await runFunction(d.ctx, "voice_decision", { escalation_id: id, decision: "approve" });
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("gate_closed");
  });

  test("only a request on a call can be decided by voice", async () => {
    const d = deskCtx({ nod: withVoice(true) });
    const { id } = await toStep(d, "remind_primary");
    const r = await runFunction(d.ctx, "voice_decision", { escalation_id: id, decision: "approve" });
    expect(r.body).toMatchObject({ recorded: false, reason: "not_on_call" });
    expect(d.ctx.store.get(id)!.state).not.toBe("closed");
  });

  test("approve closes the request as the voice manager and tells the guest; a second answer changes nothing", async () => {
    const d = deskCtx({ nod: withVoice(true) });
    const { id } = await toStep(d);
    const word = optionsFor(d.ctx, d.ctx.store.get(id)!).suggest ? "approve" : "take over";
    const r = await runFunction(d.ctx, "voice_decision", { escalation_id: id, decision: word });
    expect(r.body).toMatchObject({ recorded: true });
    expect(r.body.message_hint).toBe(r.body.reply);
    await r.later?.();
    const esc = d.ctx.store.get(id)!;
    expect(esc.state).toBe("closed");
    expect(esc.decided_by).toBe(`voice:${PRIMARY.id}`);
    expect(d.calls.some((c) => c.body?.to === GUEST && String(c.body.parameters.body[0]) === id)).toBe(true);
    const again = await runFunction(d.ctx, "voice_decision", { escalation_id: id, decision: "decline" });
    expect(again.body).toMatchObject({ recorded: false, reply: VOICE.replies.closed });
  });

  test("decline takes the named reason when valid, else the type's first; an unknown word asks again", async () => {
    const d = deskCtx({ nod: withVoice(true) });
    const { id } = await toStep(d);
    const reasons = optionsFor(d.ctx, d.ctx.store.get(id)!).reasons;
    const bad = await runFunction(d.ctx, "voice_decision", { escalation_id: id, decision: "maybe" });
    expect(bad.status).toBe(400);
    expect(bad.body.reply).toBe(VOICE.replies.ask_again);
    const r = await runFunction(d.ctx, "voice_decision", { escalation_id: id, decision: "Decline", reason: "not-a-reason" });
    expect(r.body).toMatchObject({ recorded: true, outcome: "declined" });
    expect(d.ctx.store.get(id)!.choice).toBe(reasons[0]);
  });
});
