import { describe, expect, test } from "vitest";
import { decideByLink } from "@/src/escalation/decide";
import { signLink } from "@/src/escalation/links";
import { runFunction } from "@/src/kipps/functions";
import { deskCtx, ENV, GUEST, PRIMARY } from "./kipps-fixture";

// X13 (D90), from the seventh live try (D89): a manager decided an OLDER request on the stay (a compensation complaint) while a
// newer one was still open, and the guest's next call heard nothing; a duplicate reply quoted the internal request id.

const CODE = "NOD-0001";
const COMPLAINT = { booking_code: CODE, type: "complaint_compensation", issue: "cold shower", severity: "medium", ask: "something for the trouble", ask_en: "compensation for a cold shower", guest_lang: "en", tried: "none", phone: GUEST };
const PERSON = { booking_code: CODE, type: "human_request", reason: "talk to someone", guest_lang: "en", phone: GUEST };

async function open(d: ReturnType<typeof deskCtx>, body: Record<string, unknown>) {
  const r = await runFunction(d.ctx, "request_action", body);
  await r.later?.();
  return r;
}

function decide(d: ReturnType<typeof deskCtx>, id: string, offer: string) {
  const token = signLink({ escalation_id: id, manager_id: PRIMARY.id }, { secret: ENV.NOD_LINK_SECRET!, ttlMin: 120, now: d.ctx.now() }).token;
  return decideByLink(d.ctx, token, { outcome: "changed", offer });
}

describe("a decision on an older request reaches the guest", () => {
  test("compensation decided `changed` while a newer request is open → the next call on the stay carries it, once", async () => {
    const d = deskCtx();
    const first = await open(d, COMPLAINT);
    expect(first.body.result).toBe("sent_to_manager");
    const id = String(first.body.escalation_id);
    d.clock.t += 60_000;
    const newer = await open(d, PERSON);
    expect(newer.body.escalation_id).toEqual(expect.stringMatching(/^esc_/));
    expect(newer.body.escalation_id).not.toBe(id);
    expect(d.ctx.store.latestFor(CODE)?.id).toBe(newer.body.escalation_id);

    const done = decide(d, id, d.ctx.policy.escalation.types.complaint_compensation.offers[0]);
    expect(done.ok).toBe(true);
    if (done.ok) await done.later();
    d.clock.t += 60_000;

    // «Any news on my late checkout?» without a time: needs_info, with the decision in front of it.
    const ask = await runFunction(d.ctx, "request_action", { booking_code: CODE, type: "late_checkout", guest_lang: "en", phone: GUEST });
    expect(ask.body).toMatchObject({ result: "needs_info", answered_request: id });
    expect(String(ask.body.reply).split("\n").length).toBeGreaterThan(1);

    const again = await runFunction(d.ctx, "request_action", { booking_code: CODE, type: "late_checkout", guest_lang: "en", phone: GUEST });
    expect(again.body.answered_request).toBeUndefined();
  });

  test("asking again about the older request's type → the decision is the whole answer, while the newer one stays open", async () => {
    const d = deskCtx();
    const a = await open(d, COMPLAINT);
    d.clock.t += 60_000;
    const b = await open(d, PERSON);
    const done = decide(d, String(a.body.escalation_id), d.ctx.policy.escalation.types.complaint_compensation.offers[0]);
    if (done.ok) await done.later();
    d.clock.t += 60_000;
    const r = await runFunction(d.ctx, "request_action", COMPLAINT);
    expect(r.body).toMatchObject({ result: "answered", answered_request: a.body.escalation_id, outcome: "changed" });
    expect(d.ctx.store.get(String(b.body.escalation_id))?.decided_at).toBeNull();
  });
});

describe("a decision after the guest heard the default is news again", () => {
  test("ran out to its default, told once, then decided from a card → the next call tells the new decision, once", async () => {
    const d = deskCtx();
    const a = await open(d, COMPLAINT);
    const id = String(a.body.escalation_id);
    d.ctx.store.move(id, "expired", { outcome: d.ctx.policy.escalation.types.complaint_compensation.on_expire });
    d.clock.t += 60_000;
    expect((await runFunction(d.ctx, "request_action", COMPLAINT)).body).toMatchObject({ result: "answered", answered_request: id });
    d.clock.t += 60_000;
    const done = decide(d, id, d.ctx.policy.escalation.types.complaint_compensation.offers[0]);
    expect(done.ok).toBe(true);
    if (done.ok) await done.later();
    d.clock.t += 60_000;
    expect((await runFunction(d.ctx, "request_action", COMPLAINT)).body).toMatchObject({ result: "answered", answered_request: id, outcome: "changed" });
    expect((await runFunction(d.ctx, "request_action", { booking_code: CODE, type: "late_checkout", guest_lang: "en", phone: GUEST })).body.answered_request).toBeUndefined();
  });
});

describe("the duplicate reply keeps the internal id to the agent", () => {
  test.each(["en", "ms", "hi", "ta"])("%s: no esc_ id in the guest's sentence, the id still in the result", async (lang) => {
    const d = deskCtx();
    const first = await open(d, { ...COMPLAINT, guest_lang: lang });
    const dup = await runFunction(d.ctx, "request_action", { ...COMPLAINT, guest_lang: lang });
    expect(dup.body).toMatchObject({ result: "duplicate", escalation_id: first.body.escalation_id });
    expect(String(dup.body.reply)).not.toMatch(/esc_/);
    expect(String(dup.body.reply)).not.toMatch(/[{}]/);
    expect(String(dup.body.reply).length).toBeGreaterThan(10);
  });
});
