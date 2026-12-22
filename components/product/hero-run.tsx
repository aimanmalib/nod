"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { RotateCcw } from "lucide-react";
import { demo } from "@/lib/config";
import { outcome, reached } from "@/lib/machine";
import { useRun } from "@/lib/run";
import { useT } from "@/components/kit/providers";
import { PhoneFrame } from "@/components/kit/device";
import { Stepper } from "@/components/kit/stepper";
import { Button } from "@/components/ui/button";
import { DecisionCard, GuestScreen, replyText } from "@/components/product/screens";

// `skipped`: the run did not play because the visitor asked for less motion (set after hydration, so the attribute is real).
type Run = ReturnType<typeof useRun> & { skipped: boolean };
const HeroContext = createContext<Run | null>(null);
const useHero = () => {
  const value = useContext(HeroContext);
  if (!value) throw new Error("hero parts must sit inside <HeroRun>");
  return value;
};

const AUTOPLAY_DELAY_MS = 700;

/**
 * One run shared by the phone, the card and the rail. The first paint (server HTML too) already shows the run waiting on
 * `demo.hero.firstPaint`: the guest's message, the agent's answer and the manager's card, without motion. From there it plays
 * once on load, the single unprompted motion on the page; "Replay" plays it from the start.
 */
export function HeroRun({ children }: { children: ReactNode }) {
  const run = useRun(demo.hero.scenario, undefined, undefined, demo.hero.firstPaint);
  const reduce = useReducedMotion();
  const [skipped, setSkipped] = useState(false);
  const { dispatch } = run;
  useEffect(() => {
    if (reduce) {
      setSkipped(true);
      dispatch({ type: "finish" });
      return;
    }
    const timer = setTimeout(() => dispatch({ type: "play" }), AUTOPLAY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [dispatch, reduce]);
  return <HeroContext.Provider value={{ ...run, skipped }}>{children}</HeroContext.Provider>;
}

/** Laptop: the guest's phone, with the manager's card landing in front of it when the rules want a person. */
export function HeroPhone() {
  const { state, scenario, dispatch, skipped } = useHero();
  const { t } = useT();
  return (
    <div className="flex flex-col items-end max-lg:hidden" data-autoplay={skipped ? "off" : "on"}>
      <div role="img" aria-label={t("hero.frameLabel")} className="relative w-full">
        <div aria-hidden="true">
          <PhoneFrame className="ml-auto w-70">
            <GuestScreen run={state} scenario={scenario} />
          </PhoneFrame>
          {/* initial={false}: a card already there on first paint is drawn in place; one that arrives on replay slides in */}
          <AnimatePresence initial={false}>
            {reached(state, scenario, "sent") && (
              <motion.div
                key="card"
                initial={{ opacity: 0, y: 48, rotate: 0 }}
                animate={{ opacity: 1, y: 0, rotate: -3 }}
                transition={{ type: "spring", stiffness: 210, damping: 22 }}
                className="absolute -bottom-4 left-4 w-64 @container"
              >
                <DecisionCard run={state} scenario={scenario} rows={["asks", "suggested"]} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => dispatch({ type: "play" })}
        disabled={state.phase !== "ended"}
        className="mt-6"
      >
        <RotateCcw aria-hidden="true" />
        {t("hero.replay")}
      </Button>
    </div>
  );
}

/**
 * The same run on a phone, without a drawn phone around it: the guest's chat, to the answer they get, on one side
 * and the manager's card on the other, both in the FIRST screen above the primary action. Hidden from lg up, where HeroPhone shows.
 */
export function HeroCard() {
  const { state, scenario, skipped } = useHero();
  const { t } = useT();
  const result = outcome(state, scenario);
  const reply = replyText(result, scenario);
  const answers = [
    { id: "ack", text: scenario.ack, shown: !reply && reached(state, scenario, "checked") },
    { id: "reply", text: reply ?? replyText(state.decision, scenario), shown: Boolean(reply) },
  ];
  return (
    <div role="img" aria-label={t("hero.frameLabel")} className="lg:hidden" data-autoplay={skipped ? "off" : "on"}>
      <div aria-hidden="true" className="grid grid-cols-2 items-start gap-x-3 gap-y-1" data-outcome={result}>
        <p className="text-xs font-semibold">{t("hero.cardGuest")}</p>
        <p className="text-xs font-semibold">{t("hero.cardManager")}</p>
        <div className="flex flex-col gap-2">
          <p lang={scenario.lang} className="ml-3 rounded-xl rounded-br-sm bg-accent px-3 py-2 text-sm font-medium">
            {scenario.ask}
          </p>
          {/* one cell for Nod's two answers, so the card keeps its height when the second replaces the first */}
          <div className="grid items-start text-xs">
            {answers.map(({ id, text, shown }) => (
              <motion.p
                key={id}
                lang={scenario.lang}
                data-answer={id}
                initial={false}
                animate={{ opacity: shown ? 1 : 0, y: shown ? 0 : 8 }}
                transition={{ duration: shown ? 0.25 : 0 }}
                className="col-start-1 row-start-1 mr-3 rounded-xl rounded-bl-sm bg-secondary px-3 py-2"
              >
                {text}
              </motion.p>
            ))}
          </div>
        </div>
        <div className="@container">
          <DecisionCard run={state} scenario={scenario} rows={["suggested"]} />
        </div>
      </div>
    </div>
  );
}

export function HeroRail() {
  const { state, scenario } = useHero();
  const { t } = useT();
  const steps = scenario.steps.map((id) => ({ id, ms: demo.steps[id].ms, label: t(`steps.${id}.label`) }));
  const open = outcome(state, scenario) === "open";
  return <Stepper steps={steps} active={state.phase === "idle" ? 0 : state.step} failed={open} runId={state.runId} />;
}
