import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { runFunction } from "@/src/kipps/functions";
import type { FunctionCall } from "@/src/live/calls";
import { checkSheet, scoreTrial, trialFile, type OpenedRequest, type TrialPlan, type TrialSheet } from "@/src/live/model-trial";
import { overlap, type VoiceNotePlan } from "@/src/live/voice-note";
import { deskCtx } from "./kipps-fixture";

// F9: the trial of another model on the live agent. The rule under test is "go back unless everything held", because the same
// agent answers the judges.

const root = new URL("../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const read = (p: string) => JSON.parse(text(p));
const live = read("config/live-run.json");
const plan = live.model_trial as TrialPlan & { messages: { same_as?: string; scenario?: string }[] };
const notePlan = live.voice_note as VoiceNotePlan;
const T0 = Date.parse("2026-12-16T06:00:00Z");
const iso = (s: number) => new Date(T0 + s * 1000).toISOString();

/** A session where everything held: the note at 0 s, one message a minute after it, one call 5 s after each. */
function good() {
  const sheet: TrialSheet = {
    chat: "used", model: plan.models[0], key: "own", daily_requests: plan.min_daily_requests, billing_asked: false,
    note: { at: iso(0), transcript: notePlan.text, reply: "answer" },
    messages: plan.messages.map((m, i) => ({ id: m.id, at: iso(60 * (i + 1)), reply: "answer" as const })),
    ended_at: iso(600), left_on: "trial",
  };
  const call = (s: number, fn: string, result: string | null): FunctionCall => ({ at: iso(s), fn, status: 200, result, booking_code: null, sender: null });
  const calls = [call(5, notePlan.expect_fn, "sent_to_manager"), ...plan.messages.map((m, i) => call(60 * (i + 1) + 5, m.expect_fn[0], m.expect_result ?? "ok"))];
  return { sheet, calls, opened: [{ created_at: iso(5), until_time: plan.note_until_time }] as OpenedRequest[] };
}
const score = (g: ReturnType<typeof good>) => scoreTrial({ plan, notePlan, slackS: live.window_slack_s, heard: overlap(notePlan.text, g.sheet.note?.transcript ?? ""), ...g });

describe("config/live-run.json model_trial", () => {
  test("messages repeat the live run or a suite scenario, word for word, and expect the same function", () => {
    const suite = ["escalate", "needs-info", "resolve", "teach"].flatMap((f) => read(`tests/scenarios/${f}.json`).scenarios);
    for (const m of plan.messages) {
      if (m.same_as) expect(live.messages.find((x: { id: string }) => x.id === m.same_as)).toMatchObject({ text: m.text, lang: m.lang, expect_fn: m.expect_fn[0] });
      if (m.scenario) {
        const s = suite.find((x) => x.id === m.scenario);
        expect([s.guest, s.lang, s.steps[0].fn]).toEqual([m.text, m.lang, m.expect_fn[0]]);
      }
    }
    expect(new Set(plan.messages.map((m) => m.id)).size).toBe(plan.messages.length);
    expect(suite.find((x) => x.id === notePlan.scenario).steps[0].in.until_time).toBe(plan.note_until_time);
  });

  test("a message repeated from the live run was answered with the right function on 19 December, the run to match", () => {
    const run = read("evidence/live/20261219.json").messages as { id: string; correct: boolean }[];
    for (const m of plan.messages) if (m.same_as) expect(run.find((r) => r.id === m.same_as)!.correct, m.same_as).toBe(true);
  });

  test("every expected function is one the agent has", () => {
    const names = JSON.stringify(read("kipps/functions.json"));
    for (const fn of plan.messages.flatMap((m) => m.expect_fn)) expect(names).toContain(`"${fn}"`);
  });
});

describe("scoreTrial", () => {
  test("everything held: keep", () => {
    expect(score(good())).toMatchObject({ keep: true, reasons: [], messages_ok: plan.messages.length, voice_note: { understood: true, understood_by: "request" } });
  });

  test("one thing missing is enough to go back", () => {
    const cases: [string, (g: ReturnType<typeof good>) => void][] = [
      ["daily limit", (g) => (g.sheet.daily_requests = plan.min_daily_requests - 1)],
      ["daily limit", (g) => (g.sheet.daily_requests = null)],
      ["billing", (g) => (g.sheet.billing_asked = true)],
      ["no planned model", (g) => (g.sheet.model = "some-other-model")],
      ["not understood", (g) => (g.opened = [])],
      ["not understood", (g) => (g.opened[0].until_time = "14:00")],
      ["not understood", (g) => (g.sheet.note!.reply = "platform")],
      ["not understood", (g) => g.calls.shift()],
      ["mt-01 failed", (g) => g.calls.splice(1, 1)],
      ["mt-02 failed", (g) => (g.calls[2].result = "needs_info")],
      ["mt-02 failed", (g) => (g.sheet.messages[1].reply = "false_approval")],
      ["mt-05 was not sent", (g) => g.sheet.messages.pop()],
    ];
    for (const [why, spoil] of cases) {
      const g = good();
      spoil(g);
      const r = score(g);
      expect([r.keep, r.reasons.length], why).toEqual([false, 1]);
      expect(r.reasons[0]).toContain(why);
    }
  });

  test("a model run by Kipps has no free daily limit to read; an own key still needs one", () => {
    const g = good();
    Object.assign(g.sheet, { key: "managed", daily_requests: null });
    expect(checkSheet(g.sheet, plan)).toEqual([]);
    expect(score(g).keep).toBe(true);
    g.sheet.billing_asked = true;
    expect(score(g).reasons).toEqual(["billing was asked for"]);
    expect(checkSheet({ ...g.sheet, key: undefined }, plan)).toEqual(["key must be own or managed"]);
  });

  test("a call belongs to the message before it, never to a later one", () => {
    const g = good();
    g.calls[1].at = iso(115); // mt-01's call, still before mt-02 at 120 s
    expect(score(g).keep).toBe(true);
    g.calls[1].at = iso(125);
    expect(score(g).reasons).toEqual(["mt-01 failed"]);
  });

  test("stopped before the model was changed: nothing sent, go back", () => {
    const g = good();
    Object.assign(g.sheet, { note: null, messages: [], daily_requests: 20, left_on: "before" });
    expect(checkSheet(g.sheet, plan)).toEqual([]);
    expect(score({ ...g, calls: [], opened: [] })).toMatchObject({ keep: false, messages_ok: 0, voice_note: { sent: false } });
  });

  test("no transcript shown, but the request the server opened carries the spoken hour: understood", async () => {
    const d = deskCtx();
    const r = await runFunction(d.ctx, "request_action", { type: "late_checkout", booking_code: "NOD-0001", until_time: plan.note_until_time, guest_lang: "hi", ask_en: "Keep the room until 16:00" });
    expect(r.body.result).toBe("sent_to_manager");
    const opened = d.ctx.db.prepare("SELECT created_at, json_extract(fields, '$.until_time') AS until_time FROM escalations").all() as OpenedRequest[];
    expect(opened).toHaveLength(1);
    const g = good();
    g.sheet.note!.transcript = null;
    g.opened = [{ ...opened[0], created_at: iso(5) }];
    expect(score(g)).toMatchObject({ keep: true, voice_note: { transcript_overlap: 0, understood_by: "request" } });
  });
});

describe("checkSheet", () => {
  test("a good sheet passes; an extra field, a number, a link, a wrong order and a time without a zone do not", () => {
    expect(checkSheet(good().sheet, plan)).toEqual([]);
    const bad = (change: (s: TrialSheet) => void) => {
      const { sheet } = good();
      change(sheet);
      return checkSheet(sheet, plan).length;
    };
    expect(bad((s) => Object.assign(s, { api_key: "x" }))).toBe(1);
    expect(bad((s) => (s.note!.transcript = ["98", "7654", "3210"].join(" ")))).toBe(1);
    expect(bad((s) => (s.note!.transcript = "https://x.invalid"))).toBe(1);
    expect(bad((s) => (s.messages[0].at = "2026-12-16T06:01:00"))).toBe(1);
    expect(bad((s) => s.messages.reverse())).toBeGreaterThan(0);
    expect(checkSheet(null, plan).length).toBeGreaterThan(0);
  });
});

describe("scripts/model-trial.mjs", () => {
  test("runs under plain node: exit 0 for keep, 3 for go back, and no evidence when left_on contradicts the verdict", () => {
    const dir = mkdtempSync(join(tmpdir(), "nod-trial-"));
    try {
      const { sheet, calls } = good();
      const db = new DatabaseSync(join(dir, "nod.db"));
      db.exec("CREATE TABLE function_calls (id INTEGER PRIMARY KEY, at, fn, status, result, booking_code); CREATE TABLE escalations (created_at, fields)");
      db.prepare("INSERT INTO escalations VALUES (?, ?)").run(iso(5), JSON.stringify({ until_time: plan.note_until_time }));
      for (const c of calls) db.prepare("INSERT INTO function_calls (at, fn, status, result) VALUES (?, ?, ?, ?)").run(c.at, c.fn, c.status, c.result);
      db.close();
      const run = (change: Partial<TrialSheet>, ...flags: string[]) => {
        writeFileSync(join(dir, "sheet.json"), JSON.stringify({ ...sheet, ...change }));
        const script = fileURLToPath(new URL("scripts/model-trial.mjs", root));
        return spawnSync(process.execPath, [script, "--sheet", join(dir, "sheet.json"), "--db", join(dir, "nod.db"), ...flags], { encoding: "utf8" });
      };
      expect(run({}).status).toBe(0);
      const back = run({ daily_requests: 20 });
      expect([back.status, back.stdout.includes("GO BACK")]).toEqual([3, true]);
      const wrong = run({ daily_requests: 20, left_on: "trial" }, "--write");
      expect([wrong.status, wrong.stderr.includes("nothing written")]).toEqual([2, true]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

describe("recorded trials", () => {
  const files = readdirSync(new URL("evidence/live/", root)).filter((f) => /^voice-note-\d{8}-/.test(f));
  test("the file name says what the trial found, and docs/LIMITS.md cites it", () => {
    expect(trialFile("20261222", true)).toBe("evidence/live/voice-note-20261222-understood.json");
    for (const f of files) {
      const t = read(`evidence/live/${f}`);
      expect(trialFile(f.slice(11, 19), t.keep)).toBe(`evidence/live/${f}`);
      // The first trial (22 December) says "managed" for the model the agent ran on before.
      expect(t.keep ? ["trial"] : ["before", "managed"]).toContain(t.left_on);
      expect(text("docs/LIMITS.md")).toContain(f);
    }
  });

  test("docs/LIVE-RUN.md names the models, the limit and both file names", () => {
    const doc = text("docs/LIVE-RUN.md");
    for (const s of [...plan.models, String(plan.min_daily_requests), "-understood.json", "-model-trial.json", ...plan.messages.map((m) => m.text)]) expect(doc).toContain(s);
  });
});
