"use client";

import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BellRing, Check, Clock, UserPlus } from "lucide-react";
import { cn } from "cn";
import { demo, type Card, type Scenario } from "@/lib/config";
import { minuteAfter } from "@/lib/clock";
import { outcome, reached, simAt, type Decision, type Outcome, type RunState } from "@/lib/machine";
import { useT } from "@/components/kit/providers";
import { CountUp } from "@/components/kit/count-up";
import { Mark } from "@/components/kit/logo";
import { Stamp } from "@/components/kit/stamp";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

// The three actors of one request: the guest, the manager on duty, and the front desk board.
export type ScreenProps = { run: RunState; scenario: Scenario };

const enter = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.25 } };
const timeOf = (scenario: Scenario, step: string) => minuteAfter(demo.clock.startsAt, simAt(scenario, step, demo.steps));
const settled = (result: Outcome) => result === "approved" || result === "declined" || result === "auto";
const numeral = (value: number) => String(Math.round(value));

/** What the guest reads once the run has ended. */
export const replyText = (result: Outcome, scenario: Scenario) => scenario.reply[result];

// Inside <AnimatePresence initial={false}>: a bubble already there when the screen mounts (server HTML too) is drawn in place,
// only the ones that arrive afterwards slide in.
function Bubble({ own = false, lang, children }: { own?: boolean; lang: string; children: ReactNode }) {
  return (
    <motion.p
      {...enter}
      lang={lang}
      className={cn(
        "w-fit max-w-11/12 rounded-xl px-2.5 py-2 text-xs @3xs:px-3 @3xs:text-sm",
        own ? "self-end rounded-br-sm bg-accent" : "rounded-bl-sm bg-secondary",
      )}
    >
      {children}
    </motion.p>
  );
}

/** The guest's WhatsApp chat. Newest message at the bottom; on a very small frame the oldest scrolls out of view. */
export function GuestScreen({ run, scenario }: ScreenProps) {
  const { t } = useT();
  const result = outcome(run, scenario);
  const reply = replyText(result, scenario);
  return (
    <div className="flex h-full flex-col text-left">
      <p className="flex items-center gap-1.5 border-b pb-2 text-xs font-semibold @3xs:text-sm">
        <Mark className="size-5" />
        <span className="truncate">{demo.property.name}</span>
      </p>
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-2 overflow-hidden pt-2 @3xs:justify-start @3xs:pt-3">
        {result === "idle" && <p className="m-auto text-center text-sm text-muted-foreground">{t("guest.empty")}</p>}
        <AnimatePresence initial={false}>
          {result !== "idle" && <Bubble key="ask" own lang={scenario.lang}>{scenario.ask}</Bubble>}
          {scenario.ack && reached(run, scenario, "checked") && <Bubble key="ack" lang={scenario.lang}>{scenario.ack}</Bubble>}
          {reply && <Bubble key={`reply-${result}`} lang={scenario.lang}>{reply}</Bubble>}
        </AnimatePresence>
      </div>
    </div>
  );
}

type CardRow = keyof Card;
const CARD_ROWS: readonly CardRow[] = ["asks", "tried", "policy", "suggested"];

/**
 * The one card a manager gets. `rows` picks which lines show where space is short. With `onDecide` the buttons are real; without it they are drawn, for a screen that only plays.
 * On a very small frame a decided card gives up the request line, so the stamp always lands inside the frame.
 * The card's own sentences are English on purpose: it is an English WhatsApp template.
 */
export function DecisionCard({ run, scenario, onDecide, rows = CARD_ROWS }: ScreenProps & { onDecide?: (d: Decision) => void; rows?: readonly CardRow[] }) {
  const { t } = useT();
  const { card, booking } = scenario;
  if (!card) return null;
  const decided = reached(run, scenario, "decided");
  const result = run.decision;
  return (
    <div data-outcome={decided ? result : "waiting"} className="rounded-xl border border-foreground bg-background p-3 text-left @3xs:p-4">
      <p className="text-sm font-semibold @3xs:text-base">{t("manager.title")}</p>
      <p className="text-xs text-muted-foreground">
        {booking.guest}, {t("manager.room", { room: booking.room })}
      </p>
      <dl className="mt-2 flex flex-col gap-1.5 text-xs @3xs:text-sm">
        {rows.map((row) => (
          <div key={row} className={cn((row === "tried" || row === "policy" || (row === "asks" && decided)) && "@max-3xs:hidden")}>
            <dt className="text-xs text-muted-foreground">{t(`manager.${row}`)}</dt>
            <dd lang="en" className={cn(row === "suggested" && "font-semibold")}>{card[row]}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-1 flex min-h-touch items-center @3xs:mt-3">
        {decided ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Stamp tone={result === "approved" ? "accent" : "ink"}>{t(`stamp.${result}`)}</Stamp>
            <p className="text-xs text-muted-foreground @max-3xs:hidden">
              {t("manager.by", { manager: demo.property.manager, time: timeOf(scenario, "decided") })}
            </p>
          </div>
        ) : onDecide ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="lg" onClick={() => onDecide("approved")}>
              <Check aria-hidden="true" />
              {t("manager.approve")}
            </Button>
            <Button type="button" size="lg" variant="outline" onClick={() => onDecide("declined")}>
              {t("manager.decline")}
            </Button>
          </div>
        ) : (
          <div aria-hidden="true" className="flex w-full gap-2 text-xs font-semibold @3xs:text-sm">
            <span className="flex-1 rounded-lg bg-primary px-2 py-2 text-center text-primary-foreground">{t("manager.approve")}</span>
            <span className="flex-1 rounded-lg border border-input px-2 py-2 text-center @max-3xs:hidden">{t("manager.decline")}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** The manager's phone: silent unless a person must decide, then one card, then the reminders if nobody answers. */
export function ManagerScreen({ run, scenario }: ScreenProps) {
  const { t } = useT();
  const asked = reached(run, scenario, "sent");
  const { manager, backup } = demo.property;
  const notes = [
    { step: "reminded", icon: BellRing, text: t("manager.reminder", { manager, time: timeOf(scenario, "reminded") }) },
    { step: "backup", icon: UserPlus, text: t("manager.backup", { backup, time: timeOf(scenario, "backup") }) },
    { step: "held", icon: Clock, text: t("manager.unanswered", { time: timeOf(scenario, "held") }) },
  ].filter((note) => reached(run, scenario, note.step));

  if (!asked) {
    return (
      <div className="m-auto text-center">
        <p className="text-sm font-semibold">{t("manager.quiet")}</p>
        <p className="mt-1 text-xs text-muted-foreground @3xs:text-sm">{t("manager.quietDetail")}</p>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col gap-3">
      <motion.div {...enter}>
        {/* once reminders arrive the card gives up its detail lines, so the newest reminder always fits */}
        <DecisionCard run={run} scenario={scenario} rows={notes.length > 0 ? ["asks"] : CARD_ROWS} />
      </motion.div>
      <AnimatePresence initial={false}>
        {notes.map(({ step, icon: Icon, text }, i) => (
          <motion.p
            key={step}
            {...enter}
            data-note={step}
            className={cn("flex items-start gap-1.5 text-left text-xs font-medium", i < notes.length - 1 && "@max-3xs:hidden")}
          >
            <Icon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            {text}
          </motion.p>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** The front desk board: one running total, one row per request. */
export function BoardPanel({ run, scenario }: ScreenProps) {
  const { t } = useT();
  const result = outcome(run, scenario);
  const live = result === "idle" ? [] : [{ ...scenario.booking, status: result }];
  const badge = { idle: "outline", waiting: "outline", auto: "secondary", approved: "default", declined: "secondary", open: "outline" } as const;
  return (
    <div className="text-left">
      <p className="text-sm text-muted-foreground">{t("board.closed")}</p>
      <p className="font-mono text-3xl font-semibold" data-testid="board-total">
        <CountUp value={demo.board.closedBefore + (settled(result) ? 1 : 0)} format={numeral} />
      </p>
      <table className="mt-4 w-full text-sm">
        <caption className="sr-only">{t("board.caption")}</caption>
        <thead>
          <tr className="border-b border-foreground text-left">
            <th scope="col" className="py-2 pr-3 font-semibold @max-md:hidden">{t("board.booking")}</th>
            <th scope="col" className="py-2 pr-3 font-semibold">{t("board.guest")}</th>
            <th scope="col" className="py-2 pr-3 font-semibold">{t("board.room")}</th>
            <th scope="col" className="py-2 text-right font-semibold">{t("board.status")}</th>
          </tr>
        </thead>
        <tbody>
          {[...live, ...demo.board.rows].map((row) => (
            <tr key={row.code} className="border-b" data-row={row.code}>
              <td className="py-2.5 pr-3 font-mono text-xs @max-md:hidden">{row.code}</td>
              <td className="py-2.5 pr-3">{row.guest}</td>
              <td className="py-2.5 pr-3 font-mono">{row.room}</td>
              <td className="py-2.5 text-right">
                <Badge variant={badge[row.status]}>{t(`status.${row.status}`)}</Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
