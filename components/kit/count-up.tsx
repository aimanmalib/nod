"use client";

import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "motion/react";
import { cn } from "cn";

/** A number that climbs to its new value. `format` turns the running value into text (clock, plain). */
export function CountUp({
  value,
  format,
  seconds = 0.9,
  className,
}: {
  value: number;
  format: (value: number) => string;
  seconds?: number;
  className?: string;
}) {
  const node = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const reduce = useReducedMotion();
  // React renders the first text only; after that this effect owns the node, so a re-render never flashes the end value.
  const [first] = useState(() => format(value));

  useEffect(() => {
    const el = node.current;
    if (!el || shown.current === value) return;
    if (reduce) {
      shown.current = value;
      el.textContent = format(value);
      return;
    }
    const controls = animate(shown.current, value, {
      duration: seconds,
      ease: "easeOut",
      onUpdate: (v) => {
        shown.current = v;
        el.textContent = format(v);
      },
      onComplete: () => {
        shown.current = value;
        el.textContent = format(value);
      },
    });
    return () => controls.stop();
  }, [value, format, seconds, reduce]);

  return (
    <span ref={node} className={cn("tabular-nums", className)} suppressHydrationWarning>
      {first}
    </span>
  );
}
