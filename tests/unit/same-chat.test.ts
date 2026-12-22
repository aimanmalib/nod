import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// The same-chat session of 22 December: its counts follow its own messages, the texts quote those counts with every message
// counted, and the guest is not said to have heard the approval (D141).

const root = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
const file = "evidence/live/20261222-same-chat.json";
type Run = { temperature: number; messages_sent: number; messages_with_a_call: number; messages: { id: string; called: string[] }[] };
const d = JSON.parse(read(file)) as {
  runs: Run[];
  late_checkout: { asked_at: string; approved_at: string; seconds_ask_to_approval: number; guest_told_it_was_approved: boolean };
  left_as: { temperature: number; inactivity_min: number };
};
const flat = (p: string) => read(p).replace(/\s+/g, " ");

describe("the same-chat session", () => {
  test("each run's counts are the counts of its messages, and the texts quote them", () => {
    for (const r of d.runs) {
      expect(r.messages).toHaveLength(r.messages_sent);
      expect(r.messages.filter((m) => m.called.length > 0)).toHaveLength(r.messages_with_a_call);
      const said = `${r.messages_with_a_call} of ${r.messages_sent}`;
      for (const p of ["docs/LIMITS.md", "docs/02-DECISIONS.md", file]) expect(flat(p), p).toContain(said);
    }
  });

  test("the seconds to the approval come from its two times, and LIMITS says the guest did not hear it", () => {
    const { asked_at, approved_at, seconds_ask_to_approval, guest_told_it_was_approved } = d.late_checkout;
    expect(Math.round((Date.parse(approved_at) - Date.parse(asked_at)) / 1000)).toBe(seconds_ask_to_approval);
    expect(guest_told_it_was_approved).toBe(false);
    const bullet = read("docs/LIMITS.md").split("\n- ").find((b) => b.includes(file) && b.startsWith("**The same old chat"))?.replace(/\s+/g, " ");
    expect(bullet).toContain(`${seconds_ask_to_approval} seconds after the ask`);
    expect(bullet).toContain("the guest was not told it was approved");
  });

  test("the agent file and the setup steps keep the settings the session ended with", () => {
    expect(read("kipps/agent.md")).toContain(`Temperature: **${d.left_as.temperature}**`);
    expect(read("kipps/APPLY.md")).toContain(`Temperature \`${d.left_as.temperature}\``);
    expect(read("kipps/APPLY.md")).toContain(`\`${d.left_as.inactivity_min}\``);
  });
});
