// Money as the desk sees it. The demo has no real payment provider (out of scope): ./mock.ts records charges and refunds in
// SQLite and hands out a demo pay page link. A real provider would implement the same port.

export type PaymentKind = "charge" | "refund";

/** A charge waits for the guest (link_sent) until paid; a refund is issued at once in the mock. */
export type PaymentStatus = "link_sent" | "paid" | "refunded";

export type Payment = {
  id: string;
  booking_code: string;
  kind: PaymentKind;
  amount: number;
  currency: string;
  purpose: string;
  status: PaymentStatus;
  created_at: string;
  updated_at: string;
};

export interface PaymentPort {
  /** Ask the guest to pay: returns the payment and the link the agent sends. */
  charge(booking: string, amount: number, purpose: string): { payment: Payment; link: string };
  /** Mark a charge paid (the demo pay page calls this). */
  confirm(id: string): Payment;
  refund(booking: string, amount: number, purpose: string): Payment;
  get(id: string): Payment | undefined;
  list(booking: string): Payment[];
}

export class PaymentError extends Error {
  /** Identifies the error across route bundles (see isPmsError in src/pms/port.ts). */
  readonly brand = "nod.payment_error";
  constructor(
    public code: "no_booking" | "bad_amount" | "no_payment" | "not_a_charge",
    message: string,
  ) {
    super(message);
  }
}

export const isPaymentError = (e: unknown): e is PaymentError => e instanceof Error && (e as { brand?: unknown }).brand === "nod.payment_error";
