import type { EscalationConfig, NodConfig } from "@/src/config/schema";
import type { Card } from "./card";
import { forwardOnly, isWaiting, stateAfter } from "./machine";
import type { Escalation, EscalationStore } from "./store";

// The SLA ladder (PRD §5.5 step 5, config/nod.json sla): remind the primary manager, page the backup, update the guest, call
// (G-v), expire. Timers live in the process (D-N09) but the next due time lives in the escalations table, so a restart loses
// nothing: the first tick after boot fires every step that came due while the container was down, in order, once each.

export type LadderStep = NodConfig["sla"]["ladder"][number];
export type SlaConfig = Pick<NodConfig, "sla" | "fast_clock" | "judge">;

export type Fired = {
  escalation_id: string;
  action: LadderStep["action"];
  at_min: number;
  due_at: string;
  fired_at: string;
  /** The state after the step; unchanged for a guest update or a skipped call. */
  state: Escalation["state"];
  outcome: string | null;
};

/** What a fired step does outside the database (message the manager, the guest, place a call). Wired to Kipps in P7. */
export type SlaEffect = (esc: Escalation, step: Fired) => void | Promise<void>;

export const ladderFor = (priority: string, sla: SlaConfig["sla"]) => (priority === "P0" ? sla.ladder_p0 : sla.ladder);

/** Length of one SLA minute: a real minute, or the judge-mode fast clock (1 minute = 6 s by default). */
export const minuteMs = (fast: boolean, cfg: SlaConfig) => (fast ? cfg.fast_clock.real_ms_per_minute : 60_000);

export const dueAt = (sentAt: string, step: LadderStep, ms: number) => new Date(Date.parse(sentAt) + step.at_min * ms).toISOString();

/**
 * When a step of this request comes due. In judge mode the ladder runs on the fast clock so it can be watched on /board, but the
 * last step waits judge.expire_real_min real minutes: a judge needs time to read the card and decide (D133). Counted from
 * sent_at, so a restart neither shortens nor lengthens it.
 */
export function stepDueAt(esc: Pick<Escalation, "booking_code" | "fast_clock">, sentAt: string, step: LadderStep, cfg: SlaConfig): string {
  if (step.action === "expire" && esc.booking_code?.startsWith(cfg.judge.code_prefix))
    return new Date(Date.parse(sentAt) + cfg.judge.expire_real_min * 60_000).toISOString();
  return dueAt(sentAt, step, minuteMs(esc.fast_clock, cfg));
}

export class Sla {
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private store: EscalationStore,
    private cfg: SlaConfig,
    private escalation: EscalationConfig,
    private effect: SlaEffect = () => {},
  ) {}

  /** Wire what a fired step does outside the database (the Kipps sender, src/kipps/effect.ts). The timer keeps running. */
  setEffect(effect: SlaEffect): this {
    this.effect = effect;
    return this;
  }

  private get now() {
    return this.store.now();
  }

  /**
   * Send the card, or stop at incomplete. A card with an empty field is never sent (H3): the escalation records what is
   * missing and waits for the agent to fill it. A complete card starts the ladder from now.
   */
  send(id: string, card: Card): Escalation {
    const esc = this.store.get(id);
    if (!esc) throw new Error(`no escalation ${id}`);
    if (!card.ok) return this.store.move(id, "incomplete", { missing: card.missing }, { missing: card.missing.join(",") });
    if (esc.state === "incomplete") this.store.move(id, "draft", { missing: [] });
    const sentAt = this.now.toISOString();
    const first = ladderFor(esc.priority, this.cfg.sla)[0];
    return this.store.move(
      id,
      "sent",
      { sent_at: sentAt, ladder_step: 0, next_due_at: stepDueAt(esc, sentAt, first, this.cfg) },
      { template: card.template, words: card.words, fast_clock: esc.fast_clock },
    );
  }

  /** Fire every step that is due now. Returns the steps fired, in order. */
  tick(): Fired[] {
    const now = this.now;
    const fired: Fired[] = [];
    for (const start of this.store.due(now)) {
      let esc: Escalation = start;
      const ladder = ladderFor(esc.priority, this.cfg.sla);
      while (esc.sent_at && esc.next_due_at && esc.next_due_at <= now.toISOString() && isWaiting(esc.state) && esc.ladder_step < ladder.length) {
        const step = ladder[esc.ladder_step];
        const nextStep = ladder[esc.ladder_step + 1];
        const due = esc.next_due_at;
        const patch = { ladder_step: esc.ladder_step + 1, next_due_at: nextStep ? stepDueAt(esc, esc.sent_at, nextStep, this.cfg) : null };
        const data = { action: step.action, at_min: step.at_min, due_at: due };
        const to = forwardOnly(esc.state, stateAfter(step.action, this.cfg.sla.voice_enabled));
        if (to === "expired") {
          const outcome = this.escalation.types[esc.type as keyof EscalationConfig["types"]]?.on_expire ?? "decline";
          esc = this.store.move(esc.id, "expired", { ...patch, next_due_at: null, outcome }, { ...data, outcome });
        } else if (to) {
          esc = this.store.move(esc.id, to, patch, data);
        } else {
          esc = this.store.patch(esc.id, patch);
          const skipped = step.action === "voice_call" && !this.cfg.sla.voice_enabled;
          this.store.log.append({ kind: "escalation.ladder", booking_code: esc.booking_code, ref: esc.id, data: { ...data, skipped } });
        }
        const f: Fired = { escalation_id: esc.id, ...data, fired_at: now.toISOString(), state: esc.state, outcome: esc.outcome };
        fired.push(f);
        this.run(esc, f);
      }
    }
    return fired;
  }

  private run(esc: Escalation, f: Fired) {
    Promise.resolve()
      .then(() => this.effect(esc, f))
      .catch((e: unknown) =>
        this.store.log.append({
          kind: "escalation.effect_failed",
          booking_code: esc.booking_code,
          ref: esc.id,
          data: { action: f.action, error: e instanceof Error ? e.message : String(e) },
        }),
      );
  }

  /** Start the in-process timer. The first tick runs now, which is what restores timers after a restart. */
  start(): this {
    if (this.timer) return this;
    this.tick();
    this.timer = setInterval(() => this.tick(), this.cfg.sla.tick_ms);
    this.timer.unref?.();
    return this;
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
