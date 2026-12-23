import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";
import type { NodConfig } from "@/src/config/schema";
import { WEB_CALL } from "@/src/config/voice-schema";
import { signLink } from "@/src/escalation/links";
import { runFunction } from "@/src/kipps/functions";
import { startWebCall } from "@/src/kipps/voice-web";
import { checkSteps, type EscalationStep } from "@/src/live/escalation";
import { checkPageSheet, type PageCallSheet } from "@/src/live/voice-test";
import { deskCtx, GUEST, PRIMARY } from "./kipps-fixture";

// T5b: one call from the decision page, read back by the script itself from a database the desk really wrote: judge mode, a late
// checkout, a signed link, the button, the word the voice agent sends, and the guest asking again.

const root = new URL("../../", import.meta.url);
const plan = JSON.parse(readFileSync(new URL("config/live-run.json", root), "utf8")) as { page_call: { steps: EscalationStep[] } };
const web = (n: NodConfig): NodConfig => ({
  ...n,
  sla: { ...n.sla, voice_enabled: true, runner: "server" },
  kipps: { ...n.kipps, voice: { ...n.kipps.voice, route: WEB_CALL, embed: { ...n.kipps.voice.embed, enabled: true, max_per_day: 5, max_total: 5 } } },
});

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

type Run = { press?: boolean; say?: string | null; decideAfterS?: number; ask?: boolean };
/** Plays the call, then gives the reader's input: the database file and what the tester would have written down. */
async function played({ press = true, say = "approve", decideAfterS = 20, ask = true }: Run = {}) {
  const dir = mkdtempSync(join(tmpdir(), "nod-page-call-"));
  dirs.push(dir);
  const d = deskCtx({ nod: web, path: join(dir, "nod.db") });
  const iso = () => new Date(d.clock.t).toISOString();
  const code = String((await runFunction(d.ctx, "judge_mode", { lang: "en", phone: GUEST })).body.booking_code);
  d.clock.t += 20_000;
  const r = await runFunction(d.ctx, "request_action", { type: "late_checkout", booking_code: code, until_time: "15:00", tried: "none", ask_en: "Late checkout at 15:00 tomorrow", guest_text: "Kal 3 baje?", lang: "en", phone: GUEST });
  const id = String(r.body.escalation_id);
  d.clock.t += 20_000;
  const url = press ? startWebCall(d.ctx, signLink({ escalation_id: id, manager_id: PRIMARY.id }, { secret: d.ctx.secret, ttlMin: 60, now: d.ctx.now() }).token) : null;
  const started = d.clock.t;
  d.clock.t += decideAfterS * 1000;
  if (say) await runFunction(d.ctx, "voice_decision", { decision: say, escalation_id: new URL(url!).searchParams.get("nod_request")! });
  d.clock.t += 60_000;
  const at = iso();
  if (ask) await runFunction(d.ctx, "guest_context", { phone: GUEST });
  const room = d.ctx.pms.booking(code)!.room;
  d.ctx.db.close();
  const sheet: PageCallSheet = {
    id, try: 1, ended_at: new Date(started + 45_000).toISOString(), web_call_status: 200, credits: 6,
    transcript: [{ who: "agent", text: `Hello, this is Nod. The guest in room ${room} asks: late checkout. Do you approve it?` }, { who: "manager", text: "Yes. Approve it, please." }],
    ask: { at, reply_at: new Date(d.clock.t + 5000).toISOString(), heard: true },
  };
  return { dir, sheet };
}
function read(dir: string, sheet: PageCallSheet) {
  writeFileSync(join(dir, "sheet.json"), JSON.stringify(sheet));
  const r = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", fileURLToPath(new URL("scripts/voice-page-call.mjs", root)), "--sheet", join(dir, "sheet.json"), "--db", join(dir, "nod.db")], { encoding: "utf8" });
  return { status: r.status, err: r.stderr, out: r.status === 0 ? JSON.parse(r.stdout) : null };
}

describe("scripts/voice-page-call.mjs", () => {
  test("the plan's steps are well formed, and start with the button, not with the voice step of the ladder", () => {
    expect(checkSteps(plan.page_call.steps)).toEqual([]);
    expect(plan.page_call.steps.flatMap((s) => s.event ?? [])).toContain("voice.web_started");
  });

  test("a judge's own request, approved by voice: passed, and the guest was told", async () => {
    const { dir, sheet } = await played();
    const { out, err } = read(dir, sheet);
    expect(err).toBe("");
    expect(out).toMatchObject({ passed: true, complete: true, decided_by_voice: true, decided_during_call: true, named_room: true, answer_sent: true, guest_told: true, request: { outcome: "approved" }, call: { seconds: 45 } });
  }, 60_000);

  test("not passed: silence, another room read out, or a decision after the call ended", async () => {
    const silent = await played({ say: null });
    expect(read(silent.dir, silent.sheet).out).toMatchObject({ passed: false, missing: ["function_called", "decided", "closed"], guest_told: false });
    const other = await played();
    other.sheet.transcript[0].text = "Hello. One guest request is waiting for your decision.";
    expect(read(other.dir, other.sheet).out).toMatchObject({ passed: false, decided_by_voice: true, named_room: false });
    const late = await played({ decideAfterS: 90 });
    expect(read(late.dir, late.sheet).out).toMatchObject({ passed: false, decided_by_voice: true, decided_during_call: false });
  }, 60_000);

  test("told needs both: the server's answer and the tester's word", async () => {
    const quiet = await played({ ask: false });
    expect(read(quiet.dir, quiet.sheet).out).toMatchObject({ passed: true, answer_sent: false, guest_told: false });
    const unheard = await played();
    unheard.sheet.ask!.heard = false;
    expect(read(unheard.dir, unheard.sheet).out).toMatchObject({ answer_sent: true, guest_told: false });
  }, 60_000);

  test("a request nobody pressed the button for is refused", async () => {
    const { dir, sheet } = await played({ press: false, say: null });
    expect(read(dir, sheet)).toMatchObject({ status: 2, err: expect.stringContaining("Take the call") });
  }, 60_000);
});

describe("the sheet", () => {
  const good: PageCallSheet = { id: "esc_abc", try: 1, ended_at: "2026-12-23T06:00:00Z", web_call_status: null, credits: null, transcript: [], ask: null };
  test("a call that never connected is a valid sheet; codes, links, unknown keys and times without a zone are not", () => {
    expect(checkPageSheet(good)).toEqual([]);
    expect(checkPageSheet({ ...good, phone: "x" })).toEqual(["unknown key phone"]);
    expect(checkPageSheet({ ...good, transcript: [{ who: "agent", text: "The request is call_abcdef" }] })).toHaveLength(1);
    expect(checkPageSheet({ ...good, transcript: [{ who: "agent", text: "https://x.invalid" }] })).toHaveLength(1);
    expect(checkPageSheet({ ...good, ended_at: "2026-12-23 14:00" })).toHaveLength(1);
    expect(checkPageSheet({ ...good, ask: { at: good.ended_at, reply_at: null, heard: "yes" } })).toHaveLength(1);
    expect(checkPageSheet({ ...good, ask: undefined })).toHaveLength(1);
  });
});

test("a file named browser-call holds a pass, a file named page-call-attempt does not", () => {
  const dir = new URL("evidence/voice/", root);
  expect(existsSync(dir)).toBe(true);
  for (const f of readdirSync(dir).filter((n) => /browser-call|page-call/.test(n))) expect(JSON.parse(readFileSync(new URL(f, dir), "utf8")).passed, f).toBe(/^\d{8}-browser-call\.json$/.test(f));
});

// The public texts follow the newest call that passed (D155). The form may still cite the older web test call of 22 December.
describe("the call on file", () => {
  type Call = { call: { from: string; to: string }; steps: { step: string; at: string }[]; ask: { reply_at: string }; guest_told: boolean; credits: number; first_line: string };
  const name = readdirSync(new URL("evidence/voice/", root)).filter((n) => /^\d{8}-browser-call\.json$/.test(n)).sort().at(-1)!;
  const said = (p: string) => readFileSync(new URL(p, root), "utf8").replace(/\s+/g, " ");
  const c = JSON.parse(said(`evidence/voice/${name}`)) as Call;
  const at = (step: string) => Date.parse(c.steps.find((s) => s.step === step)!.at);
  const into = Math.round((at("decided") - Date.parse(c.call.from)) / 1000);

  test("README, limits, guide, slides and talk say it ran in the browser and that no phone rang", () => {
    for (const p of ["README.md", "docs/LIMITS.md", "docs/JUDGE-GUIDE.md", "deck/kandungan.json"]) expect(said(p), p).toContain(`evidence/voice/${name}`);
    for (const p of ["README.md", "docs/LIMITS.md", "docs/JUDGE-GUIDE.md", "deck/kandungan.json", "docs/PRESENTATION.md"]) {
      expect(said(p), p).toMatch(/in the browser/);
      expect(said(p), p).toMatch(/no phone rang/i);
      expect(said(p), p).not.toMatch(/No spoken decision|no decision has been taken with it/);
      if (/^deck|PRESENTATION/.test(p)) expect(said(p), p).not.toMatch(/switched off/);
    }
    expect(said("docs/submission/FORM.md")).toMatch(/evidence\/voice\/\d{8}-(browser-call|web-test)\.json/);
  });

  test("the site's voice row is live and cites it", () => {
    const row = JSON.stringify(JSON.parse(said("data/demo.json"))).match(/\{"id":"voice","state":"(\w+)","evidence":(\[[^\]]*\])/);
    expect(row?.[1]).toBe("live");
    expect(JSON.parse(row![2])).toContain(`evidence/voice/${name}`);
  });

  test("the seconds, the credits and the guest's answer in the texts are the file's", () => {
    const limits = said("docs/LIMITS.md");
    const told = Math.round((Date.parse(c.ask.reply_at) - at("opened")) / 1000);
    expect(c.guest_told).toBe(true);
    expect(limits).toContain(`${into} seconds into the call`);
    expect(limits).toContain(`${Math.floor(told / 60)} minutes ${told % 60} seconds after the ask`);
    expect(limits).toContain(`${c.credits} credits`);
    expect(limits).toContain("a recording, not a person");
    expect(said("docs/JUDGE-GUIDE.md")).toContain(`${into} seconds into the call`);
    expect(said("deck/kandungan.json")).toContain(`"nilai": "${into} s", "label": "into a call in the browser`);
  });
});

test("the voice agent's text uses only values the page sends, and never says that a browser call has no id", () => {
  const text = readFileSync(new URL("kipps/voice-agent.md", root), "utf8");
  const pasted = text.slice(text.indexOf("\n---\n"));
  const { params } = (JSON.parse(readFileSync(new URL("config/nod.json", root), "utf8")) as NodConfig).kipps.voice.embed;
  const used = [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).filter((k) => k !== "name");
  expect(used.filter((k) => !(k in params))).toEqual([]);
  expect(pasted).toMatch(/escalation id of this call is: \{\{nod_request\}\}/);
  expect(pasted).not.toMatch(/call in the browser has no such room name/);
});
