import type { FunctionCall } from "./calls";

// Spike S1 (PRD §6, JG4, D36): does the sender's WhatsApp number reach Nod's API functions? Read from function_calls.sender
// (migration 9): per call, whether the agent passed a `phone` and whether it matched the manager list. No number is kept.

export type S1Summary = {
  calls: number;
  with_phone: number;
  manager: number;
  by_fn: Record<string, { calls: number; with_phone: number }>;
  /** Calls per place the number came from (D53): param, header:<name>, query:<name>, body:<path>, none; rows before migration 11 = unknown. */
  by_source: Record<string, number>;
  /** true once a call carried a number; false when calls exist and none did; null with no calls to judge by. */
  passed: boolean | null;
};

export function summariseS1(calls: (Pick<FunctionCall, "fn" | "sender"> & Pick<Partial<FunctionCall>, "sender_from">)[]): S1Summary {
  const seen = calls.filter((c) => c.sender !== null);
  const by_fn: S1Summary["by_fn"] = {};
  const by_source: S1Summary["by_source"] = {};
  for (const c of seen) {
    const f = (by_fn[c.fn] ??= { calls: 0, with_phone: 0 });
    f.calls++;
    if (c.sender !== "none") f.with_phone++;
    const src = c.sender_from ?? "unknown";
    by_source[src] = (by_source[src] ?? 0) + 1;
  }
  const with_phone = seen.filter((c) => c.sender !== "none").length;
  return {
    calls: seen.length,
    with_phone,
    manager: seen.filter((c) => c.sender === "manager").length,
    by_fn,
    by_source,
    passed: seen.length === 0 ? null : with_phone > 0,
  };
}
