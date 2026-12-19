// One guest request, played against the clock. Pure: no imports at run time, so `node --test` can load it directly.
export type Decision = "approved" | "declined";
export type Ending = "approved" | "auto" | "open";
export type Outcome = "idle" | "waiting" | Ending | Decision;
export type StepTiming = { ms: number; simSeconds: number };
export type Timings = Record<string, StepTiming>;
export type Path = { steps: string[]; ending: Ending };
export type RunState = { phase: "idle" | "running" | "ended"; step: number; auto: boolean; runId: number; decision: Decision };
export type RunAction = { type: "play" | "next" | "reset" | "tick" | "finish" } | { type: "decide"; decision: Decision };

export const DECISION_STEP = "decided";
export const idle: RunState = { phase: "idle", step: -1, auto: false, runId: 0, decision: "approved" };

/** A run waiting on step `id`: every step before it is complete, nothing plays until "play". Unknown id = not started. */
export function at(path: Path, id: string): RunState {
  const step = path.steps.indexOf(id);
  return step < 0 ? idle : { ...idle, phase: "running", step };
}

/** Complete the step in progress. A request that stays open ends ON its last step: nothing was finished. */
export function advance(state: RunState, path: Path): RunState {
  if (state.phase !== "running") return state;
  const step = state.step + 1;
  if (step < path.steps.length) return { ...state, step };
  return { ...state, phase: "ended", step: path.ending === "open" ? path.steps.length - 1 : step };
}

export function reduce(state: RunState, action: RunAction, path: Path): RunState {
  const fresh = (auto: boolean): RunState => ({ phase: "running", step: 0, auto, runId: state.runId + 1, decision: "approved" });
  switch (action.type) {
    case "play":
      return state.phase === "running" ? { ...state, auto: true } : fresh(true);
    case "next":
      return state.phase === "running" ? { ...advance(state, path), auto: false } : fresh(false);
    case "tick":
      return state.auto ? advance(state, path) : state;
    case "decide":
      if (state.phase !== "running" || path.steps[state.step] !== DECISION_STEP) return state;
      return { ...advance(state, path), auto: true, decision: action.decision };
    case "finish": {
      let s = fresh(false);
      while (s.phase === "running") s = advance(s, path);
      return s;
    }
    case "reset":
      return { ...idle, runId: state.runId + 1 };
  }
}

export function outcome(state: RunState, path: Path): Outcome {
  if (state.phase === "idle") return "idle";
  if (state.phase === "running") return "waiting";
  return path.ending === "approved" ? state.decision : path.ending;
}

/** True once the step with this id is complete on this path. */
export function reached(state: RunState, path: Path, id: string): boolean {
  const index = path.steps.indexOf(id);
  if (index < 0 || state.phase === "idle") return false;
  return state.phase === "ended" || state.step > index;
}

/** Seconds of hotel time that have passed when `steps` steps are complete (default: now). */
export function simElapsed(state: RunState, path: Path, timings: Timings): number {
  const done = state.phase === "idle" ? 0 : state.phase === "ended" ? path.steps.length : state.step;
  return path.steps.slice(0, done).reduce((sum, id) => sum + timings[id].simSeconds, 0);
}

/** Seconds of hotel time at which a step completes. */
export function simAt(path: Path, id: string, timings: Timings): number {
  return path.steps.slice(0, path.steps.indexOf(id) + 1).reduce((sum, step) => sum + timings[step].simSeconds, 0);
}
