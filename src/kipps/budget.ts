import type { Budget } from "@/src/config/schema";

// The credit guard (PRD §5.8, D-N05). Every Kipps call names its use; uses listed in config/budget.json guard.stops are
// refused once the last known balance is at or below judge_reserve + margin_above_reserve. Uses in guard.keeps (judge mode on
// WhatsApp) always pass, so judges can test after the build week. An HTTP 402 "Insufficient credits" counts as a zero
// balance. Top-ups are never automatic: the guard only stops spending.

export type Use = string;

export type Verdict = { ok: true } | { ok: false; reason: "below_reserve"; balance: number; floor: number };

export type WalletReading = { balance: number; at: string; source: "wallet" | "insufficient_credits" };

export class BudgetGuard {
  private last: WalletReading | null = null;

  constructor(
    private budget: Budget,
    private onReading: (r: WalletReading) => void = () => {},
  ) {}

  /** The balance under which stoppable uses are refused. */
  get floor() {
    return this.budget.judge_reserve + this.budget.guard.margin_above_reserve;
  }

  get reading() {
    return this.last;
  }

  /** Record a balance read from the wallet, or learned from a 402. Every reading is reported (evidence/credits.json on the host). */
  record(balance: number, source: WalletReading["source"], at: Date = new Date()) {
    this.last = { balance, at: at.toISOString(), source };
    this.onReading(this.last);
  }

  /** May this use spend credits now? An unknown balance does not stop anything: the first 402 or wallet reading will. */
  allow(use: Use): Verdict {
    if (this.budget.guard.keeps.includes(use)) return { ok: true };
    if (!this.last) return { ok: true };
    const stoppable = this.budget.guard.stops.includes(use);
    if (stoppable && this.last.balance <= this.floor) return { ok: false, reason: "below_reserve", balance: this.last.balance, floor: this.floor };
    return { ok: true };
  }
}
