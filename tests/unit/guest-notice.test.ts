import { describe, expect, test } from "vitest";
import { guestNoticeSchema } from "@/src/config/alert-schema";
import { settings } from "@/src/config/load";
import type { NodConfig } from "@/src/config/schema";
import { decideAs, optionsFor, type Choice } from "@/src/escalation/decide";
import { runFunction } from "@/src/kipps/functions";
import { deskCtx, GUEST, PRIMARY, type Call } from "./kipps-fixture";

// The notice to a guest whose request was decided, through a second Kipps workflow (D152). Off on the server. The config is
// frozen here, so an owner's edit of config/nod.json turns nothing red.

const NOTICE: NodConfig["kipps"]["guest_notice"] = {
  enabled: true,
  include_judge: false,
  campaign_id: "campaign-guest",
  path: "/campaign/webhook/{campaign}/inbound/",
  hours: { from: "00:00", to: "23:59", timezone: "UTC" },
  max_per_day: 10,
  credit_use: "guest_notice",
  fields: { nod_request: "{ref}", nod_outcome: "{outcome}", nod_room: "{room}" },
};
const isNotice = (c: Call) => c.url.endsWith("/campaign/webhook/campaign-guest/inbound/");

const desk = (notice: Partial<typeof NOTICE> = {}, reply?: (c: Call) => Response) =>
  deskCtx({ reply, nod: (n) => ({ ...n, kipps: { ...n.kipps, guest_notice: { ...NOTICE, ...notice } } }) });
type Desk = ReturnType<typeof desk>;

const late = { type: "late_checkout", booking_code: "NOD-0001", until_time: "14:00", ask_en: "Check out at 14:00", guest_text: "kal 2 baje tak ruk sakte hain?", guest_lang: "hi-Latn", tried: "none" };

async function open(d: Desk, input: Record<string, unknown> = late, phone = GUEST) {
  const r = await runFunction(d.ctx, "request_action", { ...input, phone });
  await r.later?.();
  d.calls.length = 0;
  return String(r.body.escalation_id);
}
async function decide(d: Desk, id: string, choice: Choice = { outcome: "taken_over" }) {
  const r = decideAs(d.ctx, id, choice, PRIMARY.id);
  if (!r.ok) throw new Error(r.error);
  await r.later();
  return r;
}
const notices = (d: Desk) => d.calls.filter(isNotice);
const templates = (d: Desk) => d.calls.filter((c) => c.url.endsWith(d.ctx.nod.kipps.paths.send_template) && c.body.to === GUEST);
const events = (d: Desk) => d.ctx.log.list().filter((e) => e.kind.startsWith("notice.")).map((e) => [e.kind, e.ref, e.data.reason]);

describe("one notice for each decided request", () => {
  test("off, as on the server: no call to the workflow, and the template goes out as before", async () => {
    expect(settings.nod.kipps.guest_notice.enabled).toBe(false);
    const d = desk({ enabled: false });
    await decide(d, await open(d));
    expect(notices(d)).toHaveLength(0);
    expect(templates(d)).toHaveLength(1);
    expect(events(d)).toEqual([]);
  });

  test("on: exactly one, to the guest, whatever the decision; the template is then not sent as well", async () => {
    const choices = (d: Desk, id: string): Choice[] => {
      const o = optionsFor(d.ctx, d.ctx.store.get(id)!);
      return [{ outcome: "changed", offer: o.offers[0] }, { outcome: "declined", reason: o.reasons[0] }, { outcome: "taken_over" }];
    };
    for (let i = 0; i < 3; i++) {
      const d = desk();
      const id = await open(d);
      expect(notices(d)).toHaveLength(0);
      const r = await decide(d, id, choices(d, id)[i]);
      await r.later();
      expect(notices(d)).toHaveLength(1);
      expect(notices(d)[0]).toMatchObject({ method: "POST", body: { phone: GUEST, custom_fields: { nod_request: id } } });
      expect(events(d)).toEqual([["notice.sent", id, undefined]]);
      expect(d.calls.filter((c) => c.body?.to === PRIMARY.phone)).toHaveLength(0);
    }
  });

  test("on: a question the manager answered counts as decided", async () => {
    const d = desk();
    const id = await open(d, { type: "unknown_question", booking_code: "NOD-0001", question_en: "Can I bring my dog?", topic: "pets", ask_en: "Asks about a dog" });
    await decide(d, id, { outcome: "answered", answer_en: "Yes, small dogs.", save: false });
    expect(notices(d)).toHaveLength(1);
    expect(templates(d)).toHaveLength(0);
  });

  test("a request still waiting, or run out without a manager, sends none", async () => {
    const d = desk();
    await open(d);
    for (let i = 0; i < 60; i++) {
      d.clock.t += 60_000;
      d.ctx.sla.tick();
    }
    await new Promise((r) => setTimeout(r, 0));
    expect(notices(d)).toHaveLength(0);
  });

  test("a judge's request sends none unless include_judge is true", async () => {
    for (const include_judge of [false, true]) {
      const d = desk({ include_judge });
      const j = await runFunction(d.ctx, "judge_mode", { phone: GUEST });
      await decide(d, await open(d, { ...late, booking_code: j.body.booking_code }));
      expect(notices(d)).toHaveLength(include_judge ? 1 : 0);
    }
  });
});

describe("when it cannot be sent", () => {
  test("outside the hours, over the daily limit, or without a number: skipped with the reason, and the template is tried", async () => {
    const out = desk({ hours: { from: "00:00", to: "00:01", timezone: "UTC" } });
    out.clock.t = Date.parse(`${out.ctx.now().toISOString().slice(0, 10)}T12:00:00Z`);
    const a = await open(out);
    await decide(out, a);
    expect(notices(out)).toHaveLength(0);
    expect(events(out)).toEqual([["notice.skipped", a, "outside_hours"]]);
    expect(templates(out)).toHaveLength(1);

    const full = desk({ max_per_day: 1 });
    await decide(full, await open(full));
    const b = await open(full, { ...late, booking_code: "NOD-0002" });
    await decide(full, b);
    expect(notices(full)).toHaveLength(0); // `open` cleared the first one
    expect(events(full).at(-1)).toEqual(["notice.skipped", b, "daily_limit"]);

    const gone = desk();
    const c = await open(gone);
    gone.ctx.phones.delete(c);
    await decide(gone, c);
    expect(gone.calls).toHaveLength(0);
    expect(events(gone)).toEqual([["notice.skipped", c, "no_contact"]]);
  });

  test("a workflow that answers 500, and a balance at the reserve: the decision stands and the guest hears it on writing again", async () => {
    const down = desk({}, (c) => (isNotice(c) ? new Response("down", { status: 500 }) : Response.json({ ok: true })));
    const poor = desk();
    poor.ctx.guard.record(poor.ctx.guard.floor, "wallet");
    for (const [d, reason, tried] of [[down, "unavailable", 1], [poor, "budget", 0]] as const) {
      const id = await open(d);
      await decide(d, id);
      expect(notices(d)).toHaveLength(tried);
      expect(events(d)).toEqual([["notice.failed", id, reason]]);
      expect(templates(d)).toHaveLength(1);
      expect(d.ctx.store.get(id)).toMatchObject({ state: "closed", outcome: "taken_over" });
      expect((await runFunction(d.ctx, "request_action", { ...late, phone: GUEST })).body.answered_request).toBe(id);
    }
  });
});

test("a sent notice is no proof the guest heard: the decision is still told when they write", async () => {
  const d = desk();
  const id = await open(d);
  await decide(d, id);
  expect((await runFunction(d.ctx, "request_action", { ...late, phone: GUEST })).body.answered_request).toBe(id);
});

test("the notice holds the request, the room and one word of outcome: no guest text, and no number in the log", async () => {
  const d = desk();
  const id = await open(d);
  await decide(d, id);
  expect(notices(d)[0].body).toEqual({ phone: GUEST, custom_fields: { nod_request: id, nod_outcome: "taken over", nod_room: d.ctx.pms.booking("NOD-0001")!.room } });
  expect(JSON.stringify(d.ctx.log.list())).not.toContain(GUEST.slice(-6));
});

test("the config's shape: an enabled notice names its workflow, knows its words, and the budget guard can stop it", () => {
  const ok = (a: Record<string, unknown>) => guestNoticeSchema.safeParse({ ...NOTICE, ...a }).success;
  expect(ok({})).toBe(true);
  expect(ok({ campaign_id: "" })).toBe(false);
  expect(ok({ campaign_id: "", enabled: false })).toBe(true);
  expect(ok({ fields: { x: "{guest_text}" } })).toBe(false);
  expect(ok({ fields: { x: "{what}" } })).toBe(false);
  expect(settings.budget.guard.stops).toContain(settings.nod.kipps.guest_notice.credit_use);
});
