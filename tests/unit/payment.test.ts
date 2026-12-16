import { describe, expect, test } from "vitest";
import { PaymentError } from "@/src/payment/port";
import { world } from "./pms-fixture";

const err = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof PaymentError ? e.code : String(e);
  }
  return "no error";
};

describe("mock payments", () => {
  test("a charge stores a waiting payment in the property currency, returns its pay link and logs it", () => {
    const { pay, log, cfg } = world();
    const { payment, link } = pay.charge("NOD-0001", 1600, "late_checkout_half");
    expect(payment).toMatchObject({ kind: "charge", status: "link_sent", amount: 1600, currency: cfg.property.currency });
    expect(link).toBe(`/pay/${payment.id}`);
    expect(pay.get(payment.id)).toEqual(payment);
    expect(log.list().at(-1)).toMatchObject({ kind: "payment.link_sent", ref: payment.id, booking_code: "NOD-0001" });
  });

  test("confirm marks a charge paid once; a second confirm changes nothing", () => {
    const { pay, log } = world();
    const { payment } = pay.charge("NOD-0001", 900, "pickup");
    expect(pay.confirm(payment.id).status).toBe("paid");
    const n = log.count();
    expect(pay.confirm(payment.id).status).toBe("paid");
    expect(log.count()).toBe(n);
  });

  test("a refund is recorded at once and listed with the stay", () => {
    const { pay } = world();
    pay.charge("NOD-0002", 900, "pickup");
    const r = pay.refund("NOD-0002", 2500, "refund_full");
    expect(r).toMatchObject({ kind: "refund", status: "refunded", amount: 2500 });
    expect(pay.list("NOD-0002").map((p) => p.kind)).toEqual(["charge", "refund"]);
    expect(err(() => pay.confirm(r.id))).toBe("not_a_charge");
  });

  test("bad amounts, unknown stays and unknown payments are refused, and nothing is stored", () => {
    const { pay, db } = world();
    expect(err(() => pay.charge("NOD-0001", 0, "x"))).toBe("bad_amount");
    expect(err(() => pay.charge("NOD-0001", -5, "x"))).toBe("bad_amount");
    expect(err(() => pay.charge("NOD-0001", Number.NaN, "x"))).toBe("bad_amount");
    expect(err(() => pay.refund("NOD-9999", 100, "x"))).toBe("no_booking");
    expect(err(() => pay.confirm("pay_missing"))).toBe("no_payment");
    expect((db.prepare("SELECT COUNT(*) AS n FROM payments").get() as { n: number }).n).toBe(0);
  });
});
