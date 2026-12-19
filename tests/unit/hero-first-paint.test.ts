import { expect, test } from "vitest";
import { demo, scenarioById } from "@/lib/config";
import { at, idle, outcome, reached, reduce } from "@/lib/machine";

// The hero's first paint is the run waiting on demo.hero.firstPaint (config), so the frame is never empty.
const path = scenarioById(demo.hero.scenario);

test("the hero's first-paint step is a step of its scenario, past the card being sent", () => {
  expect(path.steps).toContain(demo.hero.firstPaint);
  const first = at(path, demo.hero.firstPaint);
  expect(outcome(first, path)).toBe("waiting");
  expect(reached(first, path, "sent")).toBe(true);
  expect(reached(first, path, "decided")).toBe(false);
});

test("at() waits on the named step, an unknown step is not started", () => {
  const steps = { steps: ["a", "b", "c"], ending: "approved" as const };
  expect(at(steps, "b")).toEqual({ ...idle, phase: "running", step: 1 });
  expect(at(steps, "nope")).toEqual(idle);
});

test("play from the first-paint state continues the run instead of restarting it; replay starts over", () => {
  const first = at(path, demo.hero.firstPaint);
  const played = reduce(first, { type: "play" }, path);
  expect(played).toMatchObject({ phase: "running", step: first.step, auto: true });
  const ended = reduce(first, { type: "finish" }, path);
  expect(reduce(ended, { type: "play" }, path)).toMatchObject({ phase: "running", step: 0 });
});
