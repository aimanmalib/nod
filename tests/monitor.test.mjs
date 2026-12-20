// scripts/monitor.mjs (the hourly host cron, PRD M2 + §5.11), run against a temporary folder holding copies of the real
// config/monitor.json and kit.config.json. The network, notify.sh and crontab are fakes: nothing leaves the test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { fill, nextState, parseEnv, phase, run, withoutMarker } from "../scripts/monitor.mjs";

const repo = join(fileURLToPath(import.meta.url), "..", "..");
const cfg = JSON.parse(readFileSync(join(repo, "config/monitor.json"), "utf8"));
const nod = JSON.parse(readFileSync(join(repo, "config/nod.json"), "utf8"));
const before = (iso, mins) => Date.parse(iso) - mins * 60_000;
const after = (iso, mins) => Date.parse(iso) + mins * 60_000;
const MARK = cfg.cron_marker;
// A time inside the watch and before the purge, whichever of the two dates comes first.
const watchAt = (mins) => Math.min(Date.parse(cfg.watch_until), Date.parse(cfg.purge_at)) - mins * 60_000;

function sandbox() {
  const root = mkdtempSync(join(tmpdir(), "nod-monitor-"));
  mkdirSync(join(root, "config"));
  copyFileSync(join(repo, "config/monitor.json"), join(root, "config/monitor.json"));
  copyFileSync(join(repo, "kit.config.json"), join(root, "kit.config.json"));
  copyFileSync(join(repo, "config/nod.json"), join(root, "config/nod.json"));
  const sent = [];
  const calls = [];
  let tab = `0 1 * * * other job\n17 * * * * node scripts/monitor.mjs ${MARK} # ENTRI:x TAMAT:y\n`;
  const crontab = { read: () => tab, write: (t) => ((tab = t), true) };
  const reply = (status, body) => async (url, init) => {
    calls.push({ url, method: init?.method ?? "GET", auth: init?.headers?.Authorization ?? null });
    return new Response(JSON.stringify(body), { status });
  };
  const go = (now, fetcher) => run({ root, now, fetcher, notify: (t, l) => sent.push([l, t]), crontab });
  const lines = () => readFileSync(join(root, cfg.log), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return { root, sent, calls, go, reply, lines, tab: () => tab, done: () => rmSync(root, { recursive: true, force: true }) };
}

test("config dates: the purge keeps its promised day, and the cron line outlives both dates", () => {
  const ends = Date.parse(`${cfg.cron_ends}T23:59:59+08:00`);
  assert.equal(cfg.purge_at.slice(0, 10), nod.judge_data_delete_on, "purge_at is the deletion day the site promises");
  assert.ok(Date.parse(cfg.watch_until) < ends, `TAMAT:${cfg.cron_ends} on the cron line`);
  assert.ok(Date.parse(cfg.purge_at) < ends, `TAMAT:${cfg.cron_ends} on the cron line`);
  assert.ok(Date.parse(cfg.watch_until) >= Date.parse("2027-01-07T00:00:00+05:30"), "watched through the judging floor (2027-01-06) and demo days");
  assert.ok(cfg.alert_after_failures >= 1);
  for (const k of ["down", "up", "purge_failed", "purged"]) assert.equal(typeof cfg.alerts[k], "string", k);
});

test("the watch runs past the results day, not up to it", () => {
  const results = Date.parse(`${cfg.results_on}T23:59:00+05:30`);
  const margin = cfg.watch_days_after_results * 86_400_000;
  assert.ok(cfg.watch_days_after_results >= 1);
  assert.ok(Date.parse(cfg.watch_until) >= results + margin, "watch_until covers the days after the results");
});

test("phase: watch, idle, purge, end, done — in both date orders", () => {
  const early = { watch_until: "2026-12-29T00:00:00+05:30", purge_at: "2026-12-30T00:00:00+05:30" };
  assert.equal(phase(before(early.watch_until, 1), early, {}), "watch");
  assert.equal(phase(after(early.watch_until, 1), early, {}), "idle");
  assert.equal(phase(after(early.purge_at, 1), early, {}), "purge");
  assert.equal(phase(after(early.purge_at, 1), early, { purged_at: "x" }), "end");
  assert.equal(phase(after(early.purge_at, 1), early, { purged_at: "x", cron_removed_at: "y" }), "done");
  const late = { watch_until: "2027-01-04T00:00:00+05:30", purge_at: "2026-12-30T00:00:00+05:30" };
  assert.equal(phase(before(late.purge_at, 1), late, {}), "watch");
  assert.equal(phase(after(late.purge_at, 1), late, {}), "purge", "the purge does not wait for the watch");
  assert.equal(phase(after(late.purge_at, 1), late, { purged_at: "x" }), "watch", "the watch goes on after the purge");
  assert.equal(phase(after(late.watch_until, 1), late, { purged_at: "x" }), "end");
});

test("nextState alerts once on the way down and once on the way up", () => {
  const c = { alert_after_failures: 2 };
  let s = {};
  const seen = [];
  for (const ok of [true, false, false, false, true, true]) {
    const n = nextState(s, ok, c);
    s = n.state;
    seen.push(n.alert);
  }
  assert.deepEqual(seen, [null, null, "down", null, "up", null]);
});

test("helpers: fill, parseEnv, withoutMarker", () => {
  assert.equal(fill("{a} and {b}", { a: 1 }), "1 and {b}");
  assert.deepEqual(parseEnv("A=1\n# c\nB = 'two'\nbad line\n"), { A: "1", B: "two" });
  assert.equal(withoutMarker("a\nb # M\nc", "# M"), "a\nc");
  assert.equal(withoutMarker("a\nc", "# M"), null);
});

test("watch: a healthy answer is logged without secrets and nobody is told", async () => {
  const s = sandbox();
  try {
    const line = await s.go(watchAt(60), s.reply(200, { ok: true, version: "0.2.5", kipps: { balance: 812, auth: "Api-Key" }, waiting: 1, managers: 0 }));
    assert.equal(line.ok, true);
    assert.deepEqual(Object.keys(s.lines()[0]).sort(), ["balance", "http", "kind", "ms", "ok", "t", "version", "waiting"]);
    assert.equal(s.lines()[0].balance, 812);
    assert.equal(s.calls[0].url, "https://nod.sasateguh.com/api/health");
    assert.deepEqual(s.sent, []);
    assert.equal(statSync(join(s.root, cfg.log)).mode & 0o777, 0o600);
    assert.equal(statSync(join(s.root, cfg.state)).mode & 0o777, 0o600);
  } finally {
    s.done();
  }
});

test("watch: one warn after N failures in a row, one info on recovery", async () => {
  const s = sandbox();
  try {
    const t = watchAt(900);
    for (let i = 0; i < cfg.alert_after_failures + 1; i++) await s.go(t + i * 3_600_000, s.reply(503, { ok: false }));
    assert.equal(s.sent.length, 1);
    assert.equal(s.sent[0][0], "warn");
    assert.match(s.sent[0][1], /HTTP 503/);
    await s.go(t + 9 * 3_600_000, async () => {
      throw new Error("down");
    });
    assert.equal(s.sent.length, 1, "still down: no second warn");
    await s.go(t + 10 * 3_600_000, s.reply(200, { ok: true }));
    assert.deepEqual(s.sent.map((x) => x[0]), ["warn", "info"]);
    assert.equal(s.lines().at(-2).why, "no answer");
  } finally {
    s.done();
  }
});

test("idle: nothing is asked between the end of the watch and a later purge", async () => {
  const s = sandbox();
  try {
    const t = Date.parse(cfg.watch_until) < Date.parse(cfg.purge_at) ? after(cfg.watch_until, 60) : null;
    if (t !== null) {
      assert.equal(await s.go(t, s.reply(200, { ok: true })), null);
      assert.equal(s.calls.length, 0);
    }
  } finally {
    s.done();
  }
});

test("purge: posts with the admin token on its day, the watch goes on, then only its own cron line goes, once", async () => {
  const s = sandbox();
  try {
    mkdirSync(join(s.root, "state"), { recursive: true });
    writeFileSync(join(s.root, "state/nod.env"), "NOD_FN_SECRET=a\nNOD_ADMIN_TOKEN=tok-for-tests\n");
    const line = await s.go(after(cfg.purge_at, 5), s.reply(200, { ok: true, escalations: 3, followups: 2, learned: 1 }));
    assert.equal(line.ok, true);
    assert.deepEqual(s.calls[0], { url: "https://nod.sasateguh.com/api/admin/purge", method: "POST", auth: "Bearer tok-for-tests" });
    assert.match(s.sent.at(-1)[1], /3 requests, 2 follow-ups, 1 taught/);
    const watchLeft = Date.parse(cfg.watch_until) > after(cfg.purge_at, 65);
    if (watchLeft) {
      assert.ok(s.tab().includes(MARK), "the cron line stays while the demo is still watched");
      const h = await s.go(after(cfg.purge_at, 65), s.reply(200, { ok: true, version: "1.0.4" }));
      assert.equal(h.kind, "health");
      assert.equal(s.calls.filter((c) => c.method === "POST").length, 1, "purged once");
    }
    const end = Math.max(after(cfg.watch_until, 5), after(cfg.purge_at, 125));
    assert.equal(await s.go(end, s.reply(200, { ok: true })), null);
    assert.equal(s.tab(), "0 1 * * * other job\n");
    assert.equal(s.lines().at(-1).kind, "cron_removed");
    const calls = s.calls.length;
    assert.equal(await s.go(end + 3_600_000, s.reply(200, { ok: true })), null, "done: never again");
    assert.equal(s.calls.length, calls);
    assert.ok(!readFileSync(join(s.root, cfg.log), "utf8").includes("tok-for-tests"));
  } finally {
    s.done();
  }
});

test("purge: a failure warns and keeps the cron line for the next hour", async () => {
  const s = sandbox();
  try {
    mkdirSync(join(s.root, "state"), { recursive: true });
    writeFileSync(join(s.root, "state/nod.env"), "NOD_ADMIN_TOKEN=tok\n");
    const line = await s.go(after(cfg.purge_at, 5), s.reply(404, { ok: false }));
    assert.equal(line.ok, false);
    assert.equal(s.sent[0][0], "warn");
    assert.ok(s.tab().includes(MARK));
    rmSync(join(s.root, "state/nod.env"));
    assert.equal((await s.go(after(cfg.purge_at, 65), s.reply(200, { ok: true }))).why, "no admin token");
  } finally {
    s.done();
  }
});

// The rented WhatsApp number (JG16): the same hourly run asks Kipps whether the integration still exists.
const WA_KEY = "kipps-key-for-tests";
const NUMBER = ["+91", "90000", "00042"].join(" ");
function waSandbox() {
  const s = sandbox();
  mkdirSync(join(s.root, "state"), { recursive: true });
  writeFileSync(join(s.root, cfg.whatsapp.secrets), ["KIPPS_API_KEY", WA_KEY].join("=") + "\n");
  // Health is always fine; the Kipps answer comes from the list `wa` (status or "throw"), one per run.
  const route = (wa) => async (url, init) => {
    s.calls.push({ url, auth: init?.headers?.Authorization ?? null });
    if (url.endsWith(cfg.health_path)) return new Response(JSON.stringify({ ok: true }), { status: 200 });
    const next = wa.shift();
    if (next === "throw") throw new Error("socket");
    const body = next === 200 ? [{ name: "nod_csat_en", phone: NUMBER, access_token: "EAAG-secret" }, { name: "b" }] : { detail: "WhatsApp integration not found for the organization." };
    return new Response(JSON.stringify(body), { status: next });
  };
  return { ...s, route };
}

test("whatsapp: a 404 warns once, stays quiet while lost, tells once when it is back; nothing secret is logged", async () => {
  const s = waSandbox();
  try {
    const t = watchAt(900);
    const wa = [200, 404, 404, 200];
    for (let i = 0; i < 4; i++) await s.go(t + i * 3_600_000, s.route(wa));
    assert.deepEqual(s.sent.map((x) => x[0]), ["warn", "info"]);
    assert.match(s.sent[0][1], /HTTP 404/);
    assert.match(s.sent[1][1], /2 templates/);
    const kipps = s.calls.filter((c) => !c.url.endsWith(cfg.health_path));
    assert.equal(kipps.length, 4);
    assert.equal(kipps[0].url, "https://backend.kipps.ai" + cfg.whatsapp.path);
    assert.equal(kipps[0].auth, `Api-Key ${WA_KEY}`);
    const rows = s.lines().filter((l) => l.kind === "whatsapp");
    assert.deepEqual(rows.map((r) => r.ok), [true, false, false, true]);
    assert.deepEqual(Object.keys(rows[0]).sort(), ["http", "kind", "ok", "t", "templates"]);
    const log = readFileSync(join(s.root, cfg.log), "utf8");
    for (const secret of [WA_KEY, "EAAG", "00042", "nod_csat_en"]) assert.ok(!log.includes(secret), secret);
  } finally {
    s.done();
  }
});

test("whatsapp: 401, 500 or no answer is logged as unknown and neither alerts nor clears a lost number", async () => {
  const s = waSandbox();
  try {
    const t = watchAt(900);
    const wa = [401, 500, "throw", 404, "throw", 401];
    for (let i = 0, n = wa.length; i < n; i++) await s.go(t + i * 3_600_000, s.route(wa));
    assert.deepEqual(s.sent.map((x) => x[0]), ["warn"], "only the 404 alerts");
    const rows = s.lines().filter((l) => l.kind === "whatsapp");
    assert.deepEqual(rows.map((r) => r.ok), [null, null, null, false, null, null]);
    assert.equal(rows[2].why, "no answer");
    assert.equal(JSON.parse(readFileSync(join(s.root, cfg.state), "utf8")).wa_down, true, "still lost after unknown answers");
  } finally {
    s.done();
  }
});

test("whatsapp: without a Kipps key on the host nothing is asked", async () => {
  const s = sandbox();
  try {
    const line = await s.go(watchAt(60), s.reply(200, { ok: true }));
    assert.equal(s.calls.length, 1);
    assert.equal(line.wa, undefined);
  } finally {
    s.done();
  }
});
