"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { Play, RotateCcw, SkipForward } from "lucide-react";
import { config, demo } from "@/lib/config";
import { clockAfter } from "@/lib/clock";
import { outcome, simElapsed } from "@/lib/machine";
import { useRun } from "@/lib/run";
import { useT } from "@/components/kit/providers";
import { CountUp } from "@/components/kit/count-up";
import { BrowserFrame, PhoneFrame } from "@/components/kit/device";
import { Segmented } from "@/components/kit/segmented";
import { Stepper } from "@/components/kit/stepper";
import { Button } from "@/components/ui/button";
import { BoardPanel, GuestScreen, ManagerScreen } from "@/components/product/screens";

const clock = (seconds: number) => clockAfter(demo.clock.startsAt, seconds);

/**
 * Demo stage: every actor on one screen, a timed stepper above them, a clock that runs fast, and the ending nobody wants.
 * This is what goes on the projector. Play runs it, Next walks it one step at a time while you talk.
 */
export function Stage() {
  const { t } = useT();
  const [scenarioId, setScenarioId] = useState(demo.scenarios[0].id);
  const { state, scenario, dispatch } = useRun(scenarioId);
  const result = outcome(state, scenario);
  const ended = state.phase === "ended";
  const captionRef = useRef<HTMLParagraphElement>(null);
  const screensRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  // On a phone the screens sit below the controls: Play brings the caption and the screens it talks about into view. Beside
  // each other (a wide window) nothing moves.
  const play = () => {
    dispatch({ type: "play" });
    const caption = captionRef.current;
    const screens = screensRef.current;
    if (!caption || !screens || screens.getBoundingClientRect().top < caption.getBoundingClientRect().bottom) return;
    caption.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  // Changing the story mid-run would mix two of them: start clean.
  useEffect(() => {
    dispatch({ type: "reset" });
  }, [scenarioId, dispatch]);

  const caption =
    state.phase === "idle" ? t("stage.captionIdle")
    : ended ? t(`stage.end.${result}`)
    : t(`stage.caption.${scenario.steps[state.step]}`);
  const steps = scenario.steps.map((id) => ({ id, ms: demo.steps[id].ms, label: t(`steps.${id}.label`) }));

  return (
    <div data-phase={result} className="grid gap-x-12 gap-y-8 xl:grid-cols-[minmax(0,0.3fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-3xl font-bold tracking-display">{t("stage.title")}</h1>
          <p className="mt-3 text-muted-foreground">{t("stage.lead")}</p>
          <p className="mt-2 text-sm text-muted-foreground" data-testid="replay-note">{t("stage.replayNote")}</p>
        </div>
        <Segmented
          legend={t("stage.ending")}
          name="ending"
          value={scenarioId}
          onChange={setScenarioId}
          options={[
            { value: "manager", label: t("stage.storyManager") },
            { value: "auto", label: t("stage.storyAuto") },
            { value: "silent", label: t("stage.storySilent") },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={play} disabled={state.phase === "running" && state.auto}>
            <Play aria-hidden="true" />
            {ended ? t("stage.replay") : t("stage.play")}
          </Button>
          <Button variant="outline" onClick={() => dispatch({ type: "next" })} disabled={ended}>
            <SkipForward aria-hidden="true" />
            {t("stage.next")}
          </Button>
          <Button variant="ghost" onClick={() => dispatch({ type: "reset" })} disabled={state.phase === "idle"}>
            <RotateCcw aria-hidden="true" />
            {t("stage.reset")}
          </Button>
        </div>
        <p className="text-sm">
          <span className="block text-muted-foreground">{t("stage.clock")}</span>
          <CountUp value={simElapsed(state, scenario, demo.steps)} format={clock} seconds={0.8} className="font-mono text-xl font-semibold" />
        </p>
        <p ref={captionRef} aria-live="polite" data-testid="caption" className="min-h-14 scroll-mt-4 text-xl font-semibold xl:min-h-24">
          {caption}
        </p>
      </div>

      <div ref={screensRef} className="min-w-0">
        <Stepper steps={steps} active={state.step} failed={result === "open"} runId={state.runId} />
        <div className="mt-6 grid grid-cols-2 items-start gap-x-4 gap-y-10 lg:grid-cols-[auto_auto_minmax(0,1fr)] lg:gap-x-6">
          <PhoneFrame label={t("stage.guest")} className="lg:w-70">
            <GuestScreen run={state} scenario={scenario} />
          </PhoneFrame>
          <PhoneFrame label={t("stage.manager")} className="lg:w-70">
            <ManagerScreen run={state} scenario={scenario} />
          </PhoneFrame>
          <BrowserFrame label={t("stage.board")} address={`${new URL(config.url).host}/board`} className="max-lg:col-span-2">
            <BoardPanel run={state} scenario={scenario} />
          </BrowserFrame>
        </div>
      </div>
    </div>
  );
}
