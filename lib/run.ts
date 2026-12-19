"use client";

import { useEffect, useReducer } from "react";
import { demo, scenarioById, scenarioIn } from "@/lib/config";
import { at, idle, reduce, type RunAction, type RunState } from "@/lib/machine";

/** Plays one scenario against the clock. `holdAt` names a step that waits for a person instead of the timer; `lang` picks one of its variants.
 * `startAt` names the step the run already waits on when it first renders (server HTML included), so the screen is never empty. */
export function useRun(scenarioId: string, holdAt?: string, lang?: string, startAt?: string) {
  const scenario = scenarioIn(scenarioById(scenarioId), lang);
  const [state, dispatch] = useReducer((s: RunState, a: RunAction) => reduce(s, a, scenario), startAt ? at(scenario, startAt) : idle);
  const stepId = state.phase === "running" ? scenario.steps[state.step] : undefined;
  const held = stepId !== undefined && stepId === holdAt;
  useEffect(() => {
    if (!stepId || !state.auto || held) return;
    const timer = setTimeout(() => dispatch({ type: "tick" }), demo.steps[stepId].ms);
    return () => clearTimeout(timer);
  }, [stepId, state.auto, state.runId, held]);
  return { state, scenario, dispatch, held };
}
