import { randomUUID } from "node:crypto";
import { tx, type Db } from "@/src/db/open";
import type { EventLog } from "@/src/events/log";
import { PaymentError, type Payment, type PaymentPort } from "./port";

// The mock payment provider: nothing leaves the server and no money moves. Every charge, payment and refund is a row in
// `payments` and an event in the log, in the property's currency.

export type MockPaymentOptions = { db: Db; log: EventLog; currency: string; linkBase?: string; now?: () => Date };

export class MockPayments implements PaymentPort {
  private now: () => Date;
  private linkBase: string;

  constructor(private o: MockPaymentOptions) {
    this.now = o.now ?? (() => new Date());
    this.linkBase = o.linkBase ?? "/pay/";
  }

  private exists(booking: string) {
    if (!this.o.db.prepare("SELECT 1 FROM bookings WHERE code = ?").get(booking))
      throw new PaymentError("no_booking", `no booking ${booking}`);
  }

  private insert(booking: string, kind: Payment["kind"], amount: number, purpose: string, status: Payment["status"]): Payment {
    if (!Number.isFinite(amount) || amount <= 0) throw new PaymentError("bad_amount", `amount must be above 0, got ${amount}`);
    this.exists(booking);
    const at = this.now().toISOString();
    const p: Payment = {
      id: `pay_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
      booking_code: booking,
      kind,
      amount,
      currency: this.o.currency,
      purpose,
      status,
      created_at: at,
      updated_at: at,
    };
    this.o.db
      .prepare(
        "INSERT INTO payments (id, booking_code, kind, amount, currency, purpose, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(p.id, p.booking_code, p.kind, p.amount, p.currency, p.purpose, p.status, p.created_at, p.updated_at);
    return p;
  }

  charge(booking: string, amount: number, purpose: string) {
    return tx(this.o.db, () => {
      const payment = this.insert(booking, "charge", amount, purpose, "link_sent");
      const link = `${this.linkBase}${payment.id}`;
      this.o.log.append({ kind: "payment.link_sent", booking_code: booking, ref: payment.id, data: { amount, currency: payment.currency, purpose } });
      return { payment, link };
    });
  }

  confirm(id: string) {
    return tx(this.o.db, () => {
      const p = this.get(id);
      if (!p) throw new PaymentError("no_payment", `no payment ${id}`);
      if (p.kind !== "charge") throw new PaymentError("not_a_charge", `payment ${id} is a ${p.kind}`);
      if (p.status === "paid") return p;
      const at = this.now().toISOString();
      this.o.db.prepare("UPDATE payments SET status = 'paid', updated_at = ? WHERE id = ?").run(at, id);
      this.o.log.append({ kind: "payment.paid", booking_code: p.booking_code, ref: id, data: { amount: p.amount, currency: p.currency } });
      return { ...p, status: "paid" as const, updated_at: at };
    });
  }

  refund(booking: string, amount: number, purpose: string) {
    return tx(this.o.db, () => {
      const p = this.insert(booking, "refund", amount, purpose, "refunded");
      this.o.log.append({ kind: "payment.refunded", booking_code: booking, ref: p.id, data: { amount, currency: p.currency, purpose } });
      return p;
    });
  }

  get(id: string) {
    return this.o.db.prepare("SELECT * FROM payments WHERE id = ?").get(id) as Payment | undefined;
  }

  list(booking: string) {
    return this.o.db.prepare("SELECT * FROM payments WHERE booking_code = ? ORDER BY rowid").all(booking) as Payment[];
  }
}
