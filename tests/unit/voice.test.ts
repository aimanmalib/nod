import { describe, expect, test } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import type { NodConfig } from "@/src/config/schema";
import { optionsFor } from "@/src/escalation/decide";
import { ladderFor } from "@/src/escalation/sla";
import { runFunction } from "@/src/kipps/functions";
import { voiceSchema, WEB_CALL } from "@/src/config/voice-schema";
import { settings } from "@/src/config/load";
import { callRequest, voiceScript } from "@/src/kipps/voice";
import { deskCtx, GUEST, PRIMARY, settle, type Call } from "./kipps-fixture";

// The Kipps Voice Agent call on the ladder's voice_call step (J9, G-v) and the voice_decision function. The voice config is
// frozen here, so an owner's edit of the script, the voicebot or the body keys in config/nod.json turns nothing red.

const ROUTES: NodConfig["kipps"]["voice"]["routes"] = {
  phone_call: {
    path: "/speech/phone-call/",
    source: "test",
    body: { voicebot: "{voicebot}", to_phone_number: "{to}", room_name: "{room}", call_origin: "outbound", call_end_status: "started" },
  },
  sip_call: { path: "/speech/outbound-sip-call/", source: "test", body: { voicebot: "{voicebot}", to_phone_number: "{to}", room_name: "{room}", call_origin: "outbound" } },
  flow_webhook: {
    path: "/campaign/webhook/{campaign}/inbound/",
    source: "test",
    body: { phone_number: "{to}", first_name: "{manager}", custom_fields: { nod_ref: "{ref}", nod_call_script: "{script}" } },
  },
};

const VOICE: NodConfig["kipps"]["voice"] = {
  route: "phone_call",
  routes: ROUTES,
  voicebot_id: "voicebot-test",
  campaign_id: "campaign-test",
  credit_use: "voice_call",
  room: "nod-{id}",
  script: "Hello {manager}. Need {need}. Guest {guest}, room {room}. Asks {ask}. Tried {tried}. Policy {policy}. Suggested {suggested}. Say approve, decline or take over.",
  decisions: { approve: "approved", decline: "declined", take_over: "taken_over" },
  // Frozen off: these tests are about the ladder's voice step. The page's own calls are in voice-web.test.ts.
  embed: { ...settings.nod.kipps.voice.embed, enabled: false },
  replies: { recorded: "Recorded: {decision}.", ask_again: "Say approve, decline or take over.", closed: "Already closed.", none_waiting: "Nothing waits.", several_waiting: "{n} wait.", no_request: "Which request?" },
};

const withVoice = (on: boolean, voice: Partial<NodConfig["kipps"]["voice"]> = {}) => (n: NodConfig): NodConfig => ({
  ...n,
  sla: { ...n.sla, voice_enabled: on, runner: "server" },
  kipps: { ...n.kipps, voice: { ...VOICE, ...voice } },
});

const refund = { type: "refund", booking_code: "NOD-0002", amount: "2500", currency: "INR", reason: "tour cancelled", ask_en: "Refund the cancelled tour", lang: "en" };

const PATHS = ["/speech/phone-call/", "/speech/outbound-sip-call/", "/campaign/webhook/campaign-test/inbound/"];
const isCall = (c: Call) => PATHS.some((p) => c.url.endsWith(p));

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
    expect(placed[0].data).toMatchObject({ manager: PRIMARY.id, route: "phone_call", script_sent: false });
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
    expect(JSON.stringify(callRequest(d.ctx, esc, PRIMARY.phone, script).body)).not.toContain(script);
    const withScript = { ...ROUTES, phone_call: { ...ROUTES.phone_call, body: { ...ROUTES.phone_call.body, context: "{script}" } } };
    d.ctx.nod = { ...d.ctx.nod, kipps: { ...d.ctx.nod.kipps, voice: { ...VOICE, routes: withScript } } };
    expect(callRequest(d.ctx, esc, PRIMARY.phone, script).body.context).toBe(script);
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

describe("voice routes (JG11): the route config names is the one called, each with its own body", () => {
  const on = (route: string, voice: Partial<NodConfig["kipps"]["voice"]> = {}) => withVoice(true, { route, ...voice });

  test("phone_call, sip_call and flow_webhook: one POST each to their own path with their own body", async () => {
    const want: Record<string, (id: string) => [string, unknown]> = {
      phone_call: (id) => ["/speech/phone-call/", { voicebot: "voicebot-test", to_phone_number: PRIMARY.phone, room_name: `nod-${id}`, call_origin: "outbound", call_end_status: "started" }],
      sip_call: (id) => ["/speech/outbound-sip-call/", { voicebot: "voicebot-test", to_phone_number: PRIMARY.phone, room_name: `nod-${id}`, call_origin: "outbound" }],
      flow_webhook: (id) => ["/campaign/webhook/campaign-test/inbound/", { phone_number: PRIMARY.phone, first_name: PRIMARY.name, custom_fields: { nod_ref: id, nod_call_script: expect.stringContaining(PRIMARY.name) } }],
    };
    for (const [route, expected] of Object.entries(want)) {
      const d = deskCtx({ nod: on(route) });
      const { id } = await toStep(d);
      const calls = d.calls.filter(isCall);
      const [path, body] = expected(id);
      expect(calls, route).toHaveLength(1);
      expect(calls[0].url.endsWith(path), route).toBe(true);
      expect(calls[0].body, route).toEqual(body);
      expect(events(d, "voice.call_placed")[0].data, route).toMatchObject({ route, script_sent: route === "flow_webhook" });
      expect(JSON.stringify(d.ctx.log.list()), route).not.toContain(PRIMARY.phone.slice(-6));
    }
  });

  test("a route whose own id is empty is not configured: the workflow needs campaign_id, the speech routes need voicebot_id", async () => {
    for (const [route, voice] of [["flow_webhook", { campaign_id: "" }], ["sip_call", { voicebot_id: "" }]] as const) {
      const d = deskCtx({ nod: on(route, voice) });
      await toStep(d);
      expect(d.calls.filter(isCall), route).toHaveLength(0);
      expect(events(d, "voice.call_skipped")[0].data.reason, route).toBe("not_configured");
    }
    // The workflow route does not need a voicebot id: the voice agent is chosen in the workflow.
    const flow = deskCtx({ nod: on("flow_webhook", { voicebot_id: "" }) });
    await toStep(flow);
    expect(flow.calls.filter(isCall)).toHaveLength(1);
  });

  test("the schema refuses a route that is not listed and a token it does not know", () => {
    expect(voiceSchema.safeParse({ ...VOICE, route: "carrier_pigeon" }).success).toBe(false);
    const bad = { ...ROUTES, sip_call: { ...ROUTES.sip_call, body: { to: "{phone}" } } };
    expect(voiceSchema.safeParse({ ...VOICE, routes: bad }).success).toBe(false);
    expect(voiceSchema.safeParse(VOICE).success).toBe(true);
  });

  test("shipped config: the chosen route exists, every route fills every token (shape only, not the values)", () => {
    const v = settings.nod.kipps.voice;
    expect([...Object.keys(v.routes), WEB_CALL]).toContain(v.route);
    const d = deskCtx({ nod: (n) => ({ ...n, kipps: { ...n.kipps, voice: { ...v, voicebot_id: "vb", campaign_id: "cp" } } }) });
    const esc = { id: "R-1" } as Parameters<typeof callRequest>[1];
    for (const route of Object.keys(v.routes)) {
      d.ctx.nod = { ...d.ctx.nod, kipps: { ...d.ctx.nod.kipps, voice: { ...d.ctx.nod.kipps.voice, route } } };
      const r = callRequest(d.ctx, esc, "to", "said", "name");
      expect(r.path, route).toMatch(/^\/[a-z0-9/_-]+\/$/);
      expect(JSON.stringify(r.body), route).not.toMatch(/\{\w+\}/);
    }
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

describe("web_call (F3c): the request waits at the voice step and no phone is called", () => {
  const web = withVoice(true, { route: WEB_CALL });
  const late = { ...refund, booking_code: "NOD-0003", reason: "spa closed" };

  test("the voice step sends no request out, logs the wait once, and tells the guest nothing about a call", async () => {
    const d = deskCtx({ nod: web });
    const { id } = await toStep(d, "update_guest");
    const before = d.calls.length;
    const at = (a: string) => ladderFor("P1", d.ctx.nod.sla).find((s) => s.action === a)!.at_min;
    d.clock.t += (at("voice_call") - at("update_guest")) * 60_000;
    d.ctx.sla.tick();
    await settle();
    expect(d.ctx.store.get(id)!.state).toBe("voice");
    expect(d.calls).toHaveLength(before);
    expect(events(d, "voice.waiting_web_call").map((e) => [e.ref, e.data.route])).toEqual([[id, WEB_CALL]]);
    expect(events(d, "voice.call_placed")).toHaveLength(0);
  });

  test("one request waiting: a decision without an id closes it", async () => {
    const d = deskCtx({ nod: web });
    const { id } = await toStep(d);
    const r = await runFunction(d.ctx, "voice_decision", { decision: "take over" });
    expect(r.body).toMatchObject({ recorded: true, outcome: "taken_over" });
    expect(d.ctx.store.get(id)!.decided_by).toBe(`voice:${PRIMARY.id}`);
  });

  test("none waiting: a clear answer and nothing decided, also while a request is still at an earlier step", async () => {
    const d = deskCtx({ nod: web });
    const { id } = await toStep(d, "remind_primary");
    const r = await runFunction(d.ctx, "voice_decision", { decision: "approve" });
    expect(r.body).toMatchObject({ ok: true, recorded: false, reason: "none_waiting", reply: "Nothing waits." });
    expect(d.ctx.store.get(id)!.outcome).toBeNull();
  });

  test("two waiting: nothing decided without an id; the id still decides one of them", async () => {
    const d = deskCtx({ nod: web });
    const a = await toStep(d);
    // The first request expires before the second reaches the voice step on one clock, so its state is held here.
    const b = await runFunction(d.ctx, "request_action", { ...late, phone: GUEST });
    const second = String(b.body.escalation_id);
    d.ctx.store.move(second, "voice");
    const r = await runFunction(d.ctx, "voice_decision", { decision: "decline" });
    expect(r.body).toMatchObject({ recorded: false, reason: "several_waiting", reply: "2 wait." });
    for (const id of [a.id, second]) expect(d.ctx.store.get(id)!.state).toBe("voice");
    const named = await runFunction(d.ctx, "voice_decision", { escalation_id: second, decision: "decline" });
    expect(named.body).toMatchObject({ recorded: true });
    expect(d.ctx.store.get(a.id)!.state).toBe("voice");
  });

  test("a judge-mode request is never counted and never decided by voice", async () => {
    const d = deskCtx({ nod: web });
    const j = await runFunction(d.ctx, "judge_mode", {});
    const { id } = await toStep(d, "voice_call", { ...refund, booking_code: j.body.booking_code });
    expect((await runFunction(d.ctx, "voice_decision", { decision: "approve" })).body.reason).toBe("none_waiting");
    expect((await runFunction(d.ctx, "voice_decision", { escalation_id: id, decision: "approve" })).body).toMatchObject({ recorded: false, reason: "not_on_call" });
    expect(events(d, "voice.waiting_web_call")).toHaveLength(0);
  });

  test("switch off: gate closed without an id too; the decision word is always needed", async () => {
    const off = deskCtx({ nod: withVoice(false, { route: WEB_CALL }) });
    await toStep(off);
    const closed = await runFunction(off.ctx, "voice_decision", { decision: "approve" });
    expect([closed.status, closed.body.error]).toEqual([403, "gate_closed"]);
    const on = deskCtx({ nod: web });
    await toStep(on);
    expect((await runFunction(on.ctx, "voice_decision", {})).status).toBe(400);
  });

  test("the schema takes web_call as the route, never as a path of its own", () => {
    expect(voiceSchema.safeParse({ ...VOICE, route: WEB_CALL }).success).toBe(true);
    expect(voiceSchema.safeParse({ ...VOICE, routes: { ...ROUTES, [WEB_CALL]: ROUTES.phone_call } }).success).toBe(false);
  });
});

describe("voice routes as Kipps answered them (W8, measured 18 Dec 2026, evidence/voice/20261218.json)", () => {
  const v = settings.nod.kipps.voice;
  test("flow_webhook sends phone: Kipps answered 400 'phone is required' to phone_number alone", () => {
    expect(v.routes.flow_webhook.body).toHaveProperty("phone", "{to}");
  });
  test("sip_call names voicebot_id and end_user_number, the keys Kipps listed as required", () => {
    expect(v.routes.sip_call.body).toMatchObject({ voicebot_id: "{voicebot}", end_user_number: "{to}" });
  });
  test("the shipped route is not sip_call: it needs a did_number (a bought number), and none is bought", () => {
    expect(v.route).not.toBe("sip_call");
  });
});

describe("voice records say a call was placed only when a phone route took it (X6, evidence/voice/20261219-x6.json)", () => {
  const dir = "evidence/voice";
  const records = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => ({ f, r: JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) }));
  test("a 2xx from the workflow webhook alone is accepted, not placed", () => {
    // Calls in the browser (web-test, browser-call, page-call) place none; their checks are in voice-web-test and voice-page-call.
    for (const { f, r } of records.filter((x) => !/web-test|browser-call|page-call/.test(x.f))) {
      const phone2xx = r.attempts.some((a: { route: string; http: number }) => a.route !== "flow_webhook" && a.http >= 200 && a.http < 300);
      expect(r.placed, f).toBe(phone2xx);
    }
  });
  test("no record carries a phone number", () => {
    for (const { f, r } of records) expect(JSON.stringify(r), f).not.toMatch(/\+\d[\d\s-]{7,}\d|\d{10,}/);
  });
});
