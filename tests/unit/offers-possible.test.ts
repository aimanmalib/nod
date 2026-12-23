import { describe, expect, test } from "vitest";
import { decideByLink, optionsFor } from "@/src/escalation/decide";
import { readBrief } from "@/src/escalation/brief";
import { signLink } from "@/src/escalation/links";
import { runFunction } from "@/src/kipps/functions";
import { deskCtx, ENV, GUEST, PRIMARY } from "./kipps-fixture";

// D157: the decision page lists only answers that can be carried out. Both cases below come from the WhatsApp run of 23 December
// (evidence/live/20261223-rerun20-outcomes.json, lr-07 and lr-09).

type Desk = ReturnType<typeof deskCtx>;
const CODE = "NOD-0001";

async function open(d: Desk, body: Record<string, unknown>) {
  const r = await runFunction(d.ctx, "request_action", { booking_code: CODE, ask_en: "please decide", tried: "the rules", phone: GUEST, ...body });
  expect(r.body.result).toBe("sent_to_manager");
  return { esc: d.ctx.store.get(String(r.body.escalation_id))!, told: r.body.offers as string[] };
}
const link = (d: Desk, id: string) =>
  signLink({ escalation_id: id, manager_id: PRIMARY.id }, { secret: ENV.NOD_LINK_SECRET!, ttlMin: 120, now: d.ctx.now() }).token;
const refund = (amount: unknown) => ({ type: "refund", details: { amount, currency: "INR", reason: "last night" } });
const noise = { type: "complaint_compensation", issue: "noise", severity: "high", ask: "compensation" };
const listed = (d: Desk, id: string) => {
  const o = optionsFor(d.ctx, d.ctx.store.get(id)!);
  return [...(o.suggest ? [o.suggest] : []), ...o.offers];
};

describe("a refund whose amount nobody named", () => {
  test.each([0, "0", "₹0"])("amount %j: one night's rate is offered instead of a share of nothing, and it is paid back", async (zero) => {
    const d = deskCtx();
    const { esc, told } = await open(d, refund(zero));
    const offers = listed(d, esc.id);
    expect(offers).toEqual(["refund_one_night"]);
    expect(told).toEqual(offers);
    expect(decideByLink(d.ctx, link(d, esc.id), { outcome: "changed", offer: "refund_full" })).toEqual({ ok: false, error: "bad_choice" });
    const r = decideByLink(d.ctx, link(d, esc.id), { outcome: "changed", offer: "refund_one_night" });
    expect(r.ok && r.esc).toMatchObject({ outcome: "changed", choice: "refund_one_night", state: "closed" });
    const type = d.ctx.pms.booking(CODE)!.room_type;
    const rate = d.ctx.policy.property.room_types.find((t) => t.id === type)!.night_rate;
    expect(d.w.pay.list(CODE).filter((p) => p.kind === "refund").map((p) => p.amount)).toEqual([rate]);
  });

  test("a named amount keeps the full and the half refund and the credit", async () => {
    const d = deskCtx();
    const { esc } = await open(d, refund("2500"));
    expect(listed(d, esc.id)).toEqual(["refund_full", "refund_half", "credit_next_stay"]);
  });
});

describe("compensation for a complaint", () => {
  test("no choice has a hole in its text, and every one can be carried out", async () => {
    const all = listed(...(await (async () => { const d = deskCtx(); return [d, (await open(d, noise)).esc.id] as const; })()));
    expect(all.length).toBeGreaterThan(0);
    for (const offer of all) {
      const d = deskCtx();
      const { esc } = await open(d, noise);
      const token = link(d, esc.id);
      for (const lang of Object.keys(d.ctx.langs)) {
        const page = readBrief(d.ctx, token, lang);
        const label = page.ok ? page.brief.offers.find((o) => o.id === offer)?.label : undefined;
        expect(label, `${offer} in ${lang}`).toBeTruthy();
        expect(label).not.toMatch(/ ,| {2}|[{}]/);
      }
      expect(decideByLink(d.ctx, token, { outcome: "changed", offer })).toMatchObject({ ok: true });
    }
  });

  test("a free 13:00 checkout is not offered to a guest who already leaves later", async () => {
    const d = deskCtx();
    const { esc } = await open(d, noise);
    expect(listed(d, esc.id)).toContain("late_checkout_1300");
    d.ctx.pms.setCheckoutTime(CODE, "15:00");
    expect(listed(d, esc.id)).not.toContain("late_checkout_1300");
  });
});
