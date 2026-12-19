"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { demo, scenarioById, scenarioIn } from "@/lib/config";
import { minuteAfter } from "@/lib/clock";
import { DECISION_STEP, outcome, simAt, type Decision } from "@/lib/machine";
import { useRun } from "@/lib/run";
import { useT } from "@/components/kit/providers";
import { PhoneFrame } from "@/components/kit/device";
import { Stamp } from "@/components/kit/stamp";
import { Segmented } from "@/components/kit/segmented";
import { Stepper } from "@/components/kit/stepper";
import { Button } from "@/components/ui/button";
import { DecisionCard, GuestScreen, replyText } from "@/components/product/screens";

/**
 * The judge path: the whole product on one screen. Pick a guest message, send it, then play the manager if the rules
 * want one. The run stops at the decision until the visitor taps; both answers change what the guest is told.
 */
export function TryFlow() {
  const { t } = useT();
  const [scenarioId, setScenarioId] = useState(demo.scenarios[0].id);
  // The language the guest writes in, for a scenario that has more than one; the guest is answered in it.
  const [lang, setLang] = useState<string>();
  const { state, scenario, dispatch, held } = useRun(scenarioId, DECISION_STEP, lang);
  const variants = scenarioById(scenarioId).variants;
  const heading = useRef<HTMLHeadingElement>(null);

  const result = outcome(state, scenario);
  const view = held ? "decide" : result;
  const ended = state.phase === "ended";
  const time = minuteAfter(demo.clock.startsAt, simAt(scenario, DECISION_STEP, demo.steps));
  const reply = replyText(result, scenario);
  const notes: Record<string, string> = { manager: t("try.optionManager"), auto: t("try.optionAuto"), silent: t("try.optionSilent") };

  // A new state moves focus to its heading, which says what just happened.
  useEffect(() => {
    if (view !== "idle") heading.current?.focus();
  }, [view]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    dispatch({ type: "play" });
  };
  const decide = (decision: Decision) => dispatch({ type: "decide", decision });
  const steps = scenario.steps.map((id) => ({ id, ms: demo.steps[id].ms, label: t(`steps.${id}.label`), detail: t(`steps.${id}.detail`) }));

  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,calc(var(--content-max)*0.45))_auto] lg:justify-between lg:gap-24" data-phase={view}>
      <div className="min-w-0">
        {ended && (
          <Stamp tone={result === "approved" || result === "auto" ? "accent" : "ink"} className="mb-5">
            {t(`stamp.${result}`)}
          </Stamp>
        )}
        <div aria-live="polite">
          <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold tracking-display outline-none">
            {view === "idle" ? t("try.title") : t(`try.${view}`)}
          </h1>
          <p className="mt-3 text-lg text-muted-foreground">
            {view === "idle" ? t("try.lead") : t(`try.${view}Lead`, { time })}
          </p>
          {view === "idle" && (
            <p data-testid="replay-note" className="mt-4 max-w-prose border-l-2 border-border pl-3 text-sm text-muted-foreground">
              {t("try.replayNote")}
            </p>
          )}
          {reply && (
            <blockquote lang={scenario.lang} data-testid="reply" className="mt-4 max-w-prose rounded-xl rounded-bl-sm bg-secondary px-4 py-3 text-lg">
              {reply}
            </blockquote>
          )}
        </div>

        {view === "idle" && (
          <form onSubmit={submit} className="mt-8">
            <fieldset>
              <legend className="mb-3 text-sm font-semibold">{t("try.pick")}</legend>
              <div className="border-t">
                {demo.scenarios.map((s) => (
                  <label key={s.id} className="flex min-h-touch cursor-pointer items-start gap-4 border-b py-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring">
                    <input
                      type="radio"
                      name="message"
                      value={s.id}
                      checked={scenarioId === s.id}
                      onChange={() => setScenarioId(s.id)}
                      className="mt-1 size-5 shrink-0 accent-foreground outline-none"
                    />
                    <span className="min-w-0">
                      <span lang={scenarioIn(s, lang).lang} className="block text-lg font-semibold">{scenarioIn(s, lang).ask}</span>
                      <span className="mt-0.5 block text-sm text-muted-foreground">{notes[s.id]}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {variants && (
              <Segmented
                legend={t("try.pickLang")}
                name="guest-lang"
                value={scenario.lang}
                onChange={setLang}
                options={variants.map((v) => ({ value: v.lang, label: v.name, lang: v.lang }))}
                className="mt-6"
              />
            )}
            <Button type="submit" size="lg" className="mt-6">
              {t("try.submit")}
            </Button>
          </form>
        )}

        {held && (
          <div className="mt-6 max-w-form @container">
            <DecisionCard run={state} scenario={scenario} onDecide={decide} />
          </div>
        )}

        {view !== "idle" && (
          <div className="mt-8">
            {ended && (
              <div className="mb-8 flex flex-wrap gap-3">
                <Button type="button" size="lg" onClick={() => dispatch({ type: "reset" })}>
                  {t("try.again")}
                </Button>
                <Button asChild size="lg" variant="outline" className="h-auto min-h-13 max-w-full py-2 whitespace-normal">
                  <Link href="/stage" prefetch={false}>{t("try.seeStage")}</Link>
                </Button>
              </div>
            )}
            <Stepper steps={steps} active={state.step} failed={result === "open"} layout="list" runId={state.runId} />
          </div>
        )}
      </div>

      <div className="max-lg:hidden">
        <PhoneFrame label={t("try.guestView")} className="w-70">
          <div aria-hidden="true" className="h-full">
            <GuestScreen run={state} scenario={scenario} />
          </div>
        </PhoneFrame>
      </div>
    </div>
  );
}
