import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { NodConfig } from "@/src/config/schema";
import { runFunction } from "@/src/kipps/functions";
import { checkSteps, escalationTimeline, pickRequest, requestRows, type CallRow, type EscalationStep } from "@/src/live/escalation";
import { callWindow, checkTranscript, scoreVoiceTest, untilCallEnd } from "@/src/live/voice-test";
import { deskCtx, settle } from "./kipps-fixture";

// F3b: the browser test of the voice agent. The desk runs the real path (a request without a guest number, the ladder, the
// decision the voice agent sends), then the reader judges it from the same database. The ladder is frozen here, and the calls
// from the decision page are off: this test starts its call in the Kipps dashboard, which names no request.

type Try = Record<string, unknown> & { type: string; booking_code: string };
const root = new URL("../../", import.meta.url);
const read = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const plan = read("config/live-run.json") as {
  window_slack_s: number;
  voice_test: { clip: { id: string; file: string; text: string }; margin_min: number; tries: Try[]; steps: EscalationStep[] };
};
const { voice_test: vt } = plan;
const LADDER: NodConfig["sla"]["ladder"] = [
  { at_min: 5, action: "remind_primary" },
  { at_min: 10, action: "update_guest" },
  { at_min: 15, action: "voice_call" },
  { at_min: 30, action: "expire" },
];
const web = (n: NodConfig): NodConfig => ({
  ...n,
  sla: { ...n.sla, ladder: LADDER, voice_enabled: true, runner: "server" },
  kipps: { ...n.kipps, voice: { ...n.kipps.voice, route: "web_call", embed: { ...n.kipps.voice.embed, enabled: false } } },
});

async function openAndWait(minutes: number) {
  const d = deskCtx({ nod: web });
  const r = await runFunction(d.ctx, "request_action", { ...vt.tries[0], booking_code: "NOD-0001" });
  expect(r.body.result).toBe("sent_to_manager");
  await r.later?.();
  d.clock.t += minutes * 60_000;
  d.ctx.sla.tick();
  await settle();
  d.clock.t += 20_000; // the agent greets first
  return { d, id: String(r.body.escalation_id) };
}

function score({ d, id }: Awaited<ReturnType<typeof openAndWait>>, call: { from: string; to: string }, later: CallRow[] = []) {
  const req = pickRequest(d.ctx.db, "", id)!;
  const all = requestRows(d.ctx.db, req, req.created_at);
  const rows = untilCallEnd({ events: all.events, calls: [...all.calls, ...later] }, call);
  return scoreVoiceTest({ timeline: escalationTimeline(req, vt.steps, rows, plan.window_slack_s), decided_by: d.ctx.store.get(id)!.decided_by, calls: rows.calls, call });
}
const around = (t: number) => ({ from: new Date(t - 30_000).toISOString(), to: new Date(t + 30_000).toISOString() });

describe("voice web test (F3b)", () => {
  test("the plan: steps are well formed, no guest number is sent, each try has its own booking", () => {
    expect(checkSteps(vt.steps)).toEqual([]);
    for (const t of vt.tries) expect(Object.keys(t)).not.toContain("phone");
    expect(new Set(vt.tries.map((t) => t.booking_code)).size).toBe(vt.tries.length);
  });

  test("the call runs between the voice step and the expiry, a margin inside both", () => {
    const w = callWindow("2026-12-16T06:00:00.000Z", LADDER, 1);
    expect(w).toEqual({ voice_step: "2026-12-16T06:15:00.000Z", call_from: "2026-12-16T06:16:00.000Z", end_by: "2026-12-16T06:29:00.000Z" });
    expect(callWindow("2026-12-16T06:00:00.000Z", LADDER.slice(0, 2), 1)).toBeNull();
  });

  test("approve spoken at the voice step, without an id: passed, and no guest was messaged", async () => {
    const run = await openAndWait(16);
    const r = await runFunction(run.d.ctx, "voice_decision", { decision: "approve" });
    expect(r.body).toMatchObject({ recorded: true, outcome: "approved" });
    await r.later?.();
    const s = score(run, around(run.d.clock.t));
    expect(s).toMatchObject({ passed: true, complete: true, decided_by_voice: true, function_calls: 1 });
    expect(run.d.ctx.phones.has(run.id)).toBe(false);
  });

  test("not passed: nobody spoke, the word came outside the call, or the function came too early", async () => {
    const silent = await openAndWait(16);
    expect(score(silent, around(silent.d.clock.t))).toMatchObject({ passed: false, function_calls: 0, missing: ["function_called", "decided", "closed"] });

    const late = await openAndWait(16);
    await runFunction(late.d.ctx, "voice_decision", { decision: "approve" });
    expect(score(late, around(late.d.clock.t + 300_000))).toMatchObject({ passed: false, complete: true, decided_during_call: false });

    const early = await openAndWait(6);
    expect((await runFunction(early.d.ctx, "voice_decision", { decision: "approve" })).body.reason).toBe("none_waiting");
    expect(score(early, around(early.d.clock.t)).passed).toBe(false);
  });

  test("a function call made after this call ended belongs to the next try, not to this request", async () => {
    const silent = await openAndWait(16);
    const next: CallRow = { at: new Date(silent.d.clock.t + 1_800_000).toISOString(), fn: "voice_decision", status: 200, booking_code: null };
    const s = score(silent, around(silent.d.clock.t), [next]);
    expect(s.steps.find((x) => x.step === "function_called")?.at).toBeNull();
    expect(s.missing).toContain("function_called");
  });

  test("once a pass is on file, the public texts cite it, call it a web test call and say no phone rang", () => {
    const pass = readdirSync(new URL("evidence/voice/", root)).filter((n) => /^\d{8}-web-test\.json$/.test(n)).at(-1);
    if (!pass) return;
    for (const p of ["README.md", "docs/LIMITS.md", "docs/JUDGE-GUIDE.md", "docs/submission/FORM.md"]) {
      const said = readFileSync(new URL(p, root), "utf8");
      expect(said, p).toContain(`evidence/voice/${pass}`);
      expect(said, p).toMatch(/web test call/);
      expect(said, p).toMatch(/no phone rang/);
      expect(said, p).not.toMatch(/No spoken decision/);
    }
    // The site's own row says how real it is and cites the same file.
    const row = JSON.stringify(read("data/demo.json")).match(/\{"id":"voice","state":"(\w+)","evidence":(\[[^\]]*\])/);
    expect(row?.[1]).toBe("live");
    expect(JSON.parse(row![2])).toContain(`evidence/voice/${pass}`);
  });

  test("a transcript with a phone number, a link or an unknown speaker is refused", () => {
    expect(checkTranscript([{ who: "agent", text: "Approve until 14:00?" }, { who: "manager", text: "Yes." }])).toEqual([]);
    const digits = ["98", "7654", "3210"].join(" ");
    expect(checkTranscript([{ who: "agent", text: `Call ${digits}` }, { who: "agent", text: "https://x.invalid" }, { who: "bot", text: "x" }])).toHaveLength(3);
    expect(checkTranscript([])).toHaveLength(1);
  });

  test("the clip matches its record; a file named web-test holds a pass", () => {
    const rec = read("evidence/voice/web-test-clip.json") as { id: string; file: string; sha256: string; text: string };
    expect(rec).toMatchObject({ id: vt.clip.id, file: vt.clip.file, text: vt.clip.text });
    expect(createHash("sha256").update(readFileSync(new URL(rec.file, root))).digest("hex")).toBe(rec.sha256);
    for (const f of readdirSync(new URL("evidence/voice/", root)).filter((n) => /^\d{8}-web-test/.test(n)))
      expect(read(`evidence/voice/${f}`).passed).toBe(!f.includes("-failed-"));
  });
});
