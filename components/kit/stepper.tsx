"use client";

import { motion } from "motion/react";
import { Check, X } from "lucide-react";
import { cn } from "cn";
import { useT } from "@/components/kit/providers";

export type StepperStep = { id: string; label: string; detail?: string; ms: number };
/** Labels that fit side by side under the rail on a 320 px phone, in both languages. */
const RAIL_LABELS_MAX = 3;

type StepState = "done" | "active" | "pending" | "failed";

/**
 * Timed stepper. `active` is the index of the step in progress (-1 = not started, steps.length = all done).
 * The bar after each marker fills for as long as that step takes, so the wait is visible, not implied.
 * layout "rail" = one horizontal line (hero, stage). layout "list" = vertical with a sentence per step (judge path).
 */
export function Stepper({
  steps,
  active,
  failed = false,
  layout = "rail",
  runId = 0,
  className,
}: {
  steps: StepperStep[];
  active: number;
  failed?: boolean;
  layout?: "rail" | "list";
  runId?: number;
  className?: string;
}) {
  const { t } = useT();
  const stateOf = (i: number): StepState => (i < active ? "done" : i > active ? "pending" : failed ? "failed" : "active");
  const rail = layout === "rail";
  // On a phone a long rail names only the step that matters now; the other labels stay for screen readers.
  const crowded = rail && steps.length > RAIL_LABELS_MAX;

  return (
    <ol
      aria-label={t("steps.progress")}
      className={cn(rail ? "grid" : "flex flex-col", className)}
      // every step shares the width equally except the last, which only needs its label: the line then reaches the right edge
      style={rail ? { gridTemplateColumns: `repeat(${steps.length - 1}, minmax(0, 1fr)) auto` } : undefined}
    >
      {steps.map((step, i) => {
        const state = stateOf(i);
        const last = i === steps.length - 1;
        const current = i === Math.min(Math.max(active, 0), steps.length - 1);
        const fill = state === "done" ? 1 : state === "active" ? 1 : state === "failed" ? 0.5 : 0;
        const bar = !last && (
          <span className={cn("relative block overflow-hidden rounded-full bg-border", rail ? "mx-1.5 h-0.5 flex-1" : "my-1.5 w-0.5 flex-1")}>
            <motion.span
              key={`${runId}-${state === "pending" ? "p" : "f"}`}
              className={cn("absolute inset-0", rail ? "origin-left" : "origin-top", state === "failed" ? "bg-foreground" : "bg-primary")}
              initial={rail ? { scaleX: state === "active" ? 0 : fill } : { scaleY: state === "active" ? 0 : fill }}
              animate={rail ? { scaleX: fill } : { scaleY: fill }}
              transition={state === "active" ? { duration: step.ms / 1000, ease: "linear" } : { duration: 0 }}
            />
          </span>
        );
        return (
          <li key={step.id} data-step={step.id} data-state={state} className={cn(rail ? "min-w-0 pr-1" : "flex gap-4")}>
            <div className={cn("flex items-center", rail ? "" : "flex-col")}>
              <Marker state={state} />
              {bar}
            </div>
            <div className={cn(rail ? "mt-3 pr-2" : "pb-5", crowded && !current && "max-sm:sr-only")} data-label="">
              <p className={cn("font-semibold", rail ? "text-xs sm:text-sm" : "text-base", state === "pending" && "text-muted-foreground")}>
                {step.label}
                <span className="sr-only">, {t(`steps.state.${state}`)}</span>
              </p>
              {!rail && step.detail && <p className="mt-0.5 text-sm text-muted-foreground">{step.detail}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Marker({ state }: { state: StepState }) {
  return (
    <span
      className={cn(
        "relative grid size-6 shrink-0 place-items-center rounded-full border-2",
        state === "done" && "border-primary bg-primary text-primary-foreground",
        state === "active" && "border-primary bg-background",
        state === "pending" && "border-input bg-background",
        state === "failed" && "border-foreground bg-foreground text-background",
      )}
    >
      {state === "done" && <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />}
      {state === "failed" && <X aria-hidden="true" className="size-3.5" strokeWidth={3} />}
      {state === "active" && (
        <motion.span
          aria-hidden="true"
          className="size-2.5 rounded-full bg-primary"
          animate={{ scale: [1, 1.5, 1] }}
          transition={{ duration: 0.9, repeat: 2, ease: "easeInOut" }}
        />
      )}
    </span>
  );
}
