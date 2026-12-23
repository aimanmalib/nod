import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// Every live try of deciding by a reply (evidence/live/<YYYYMMDD>-decide-try.json, Q3b, D113) is cited in docs/LIMITS.md, and
// what LIMITS and README say matches it: while no try called decide_request, LIMITS says so and must not keep "not yet tried
// live"; an agent that wrote a decision the server never recorded is named; README claims no decision made by a reply.

const root = new URL("../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const limits = text("docs/LIMITS.md");
const readme = text("README.md");
const files = readdirSync(new URL("evidence/live/", root)).filter((f) => /^\d{8}-decide-try\.json$/.test(f)).sort();
type Try = {
  decide_request_called: boolean;
  agent_claimed_decision: boolean;
  server_decision: string | null;
  server: { decide_request_calls: number };
  agent_setup?: { agent_instructions?: string };
  second_try?: Try;
  tries?: Try[];
};
/** A file holds the day's first try, its second one under `second_try`, or a list of them under `tries`. */
const triesOf = (f: string) => {
  const t = JSON.parse(text(`evidence/live/${f}`)) as Try;
  return [t, ...(t.second_try ? [t.second_try] : []), ...(t.tries ?? [])];
};
const TIMES = ["", "once", "twice", "three times", "four times", "five times"];
/** Every live reading in which the agent wrote a decision the server never recorded, whatever the session was for (D123). */
const readings = readdirSync(new URL("evidence/live/", root))
  .filter((f) => f.endsWith(".json"))
  .flatMap((f) => triesOf(f).map((t, i) => ({ f, i, t })));
const falseDecisions = readings
  .map((r) => r.t)
  .filter((t) => t.agent_claimed_decision && !t.server_decision).length;

describe("live reply-to-decide tries", () => {
  test("there is at least one try", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  test.each(files)("%s is cited in LIMITS with its outcome", (f) => {
    const all = triesOf(f);
    const t = all[0];
    for (const x of all) expect(x.decide_request_called).toBe(x.server.decide_request_calls > 0);
    const bullet = limits.split("\n- ").find((b) => b.includes(`evidence/live/${f}`));
    expect(bullet, `docs/LIMITS.md cites evidence/live/${f}`).toBeDefined();
    if (!t.decide_request_called) {
      expect(bullet).toMatch(/did not call `decide_request`/);
      expect(bullet).not.toMatch(/not yet tried live/i);
    }
    expect(bullet).toContain(`tried ${TIMES[all.length]} live`);
    if (all.length > 1) expect(bullet).toContain("`second_try`");
    if (t.agent_claimed_decision && !t.server_decision) expect(bullet).toMatch(/server never recorded/i);
  });

  test("a reading that notes an answer from the chat history says whether it claimed a decision", () => {
    const fromHistory = readings.filter(({ t }) => {
      const own = JSON.stringify({ ...t, second_try: undefined, tries: undefined, totals: undefined, reading: undefined });
      return /(answered|written|wrote)[^"]*from (the|its) (chat|earlier)|from earlier messages/i.test(own);
    });
    expect(fromHistory.length).toBeGreaterThan(0);
    const undeclared = fromHistory.filter(({ t }) => typeof t.agent_claimed_decision !== "boolean");
    expect(undeclared.map(({ f, i }) => `${f}#${i}`)).toEqual([]);
  });

  test("LIMITS counts the false approvals and cites every reading that holds one", () => {
    const bullet = limits.split("\n- ").find((b) => b.startsWith("**A false approval,"));
    expect(bullet).toContain(`**A false approval, ${TIMES[falseDecisions]} live`);
    for (const { f, t } of readings) if (t.agent_claimed_decision && !t.server_decision) expect(bullet).toContain(`evidence/live/${f}`);
  });

  test("README claims no reply decision while no try reached decide_request", () => {
    const reached = files.flatMap(triesOf).some((t) => t.decide_request_called);
    if (reached) return;
    expect(readme).not.toMatch(/replying approve|reply approve [0-9]|decide by replying|all eleven/i);
    expect(readme).toMatch(/`decide_request` added (on )?\d+ December,? (and )?not yet called from a chat/);
  });

  test("README's agent row and its Limits section match what the tries measured", () => {
    const tries = files.flatMap(triesOf);
    const row = readme.split("\n").find((l) => l.startsWith("| WhatsApp agent |"));
    expect(row, "README has the WhatsApp agent row").toBeDefined();
    // An agent that wrote a decision the server never recorded broke the rule: README may not state it as unqualified fact.
    if (falseDecisions) {
      expect(row).not.toMatch(/(?<!told )never claims an action/i);
      // The row links to the section that says how often it broke (D145).
      expect(row).toContain("](#limits)");
      expect(readme.slice(readme.indexOf("## Limits"))).toContain(`wrote a false approval ${TIMES[falseDecisions]} live`);
    }
    // Once a try records rule 13 as pasted, README may not still say it is not.
    if (tries.some((t) => /rule 13[^.]*saved Active/i.test(t.agent_setup?.agent_instructions ?? ""))) {
      expect(readme).not.toMatch(/rule 13 not yet/i);
    }
  });
});
