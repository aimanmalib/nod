#!/usr/bin/env node
// Host monitor for the judged demo (PRD M2, §5.11). One hourly cron line runs it; config/monitor.json holds every date,
// path and text. It must run on the host's plain node (v18): no TypeScript, no dependencies, global fetch only.
//   until watch_until: GET <url>/api/health, append one line to state/monitor.jsonl (HTTP code, ok, version, credit balance,
//                      waiting requests; no secrets, no numbers); alert once when it fails alert_after_failures times in a row
//                      and once when it answers again. Then GET the Kipps template list with the key from state/kipps.env:
//                      404 means the rented WhatsApp number is no longer connected; alert once, and once when it is back.
//   from purge_at:     POST <url>/api/admin/purge with NOD_ADMIN_TOKEN from state/nod.env (wipes guest and judge text) once;
//                      a failed purge alerts and is retried next hour. The purge date does not wait for the watch: when
//                      purge_at comes first, the watch goes on after it (D84).
//   once both are over: remove its own cron line (the line carrying cron_marker). Between watch_until and a later
//                      purge_at: nothing.
// Overrides for tests and dry runs: MONITOR_NOW (ISO time), MONITOR_ROOT (folder holding config/ and state/), NOTIFY_CMD
// (default ~/bin/notify.sh), MONITOR_CRONTAB (crontab binary, default "crontab").
import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** What this run does at `now`. */
export function phase(now, cfg, state) {
  if (now >= Date.parse(cfg.purge_at) && !state.purged_at) return "purge";
  if (now < Date.parse(cfg.watch_until)) return "watch";
  if (now < Date.parse(cfg.purge_at)) return "idle";
  return state.cron_removed_at ? "done" : "end";
}

/** Fold one result into the stored state under `<prefix>fails` / `<prefix>down`; `alert` is "down", "up" or null. */
export function nextState(state, ok, cfg, prefix = "") {
  const [fk, dk] = [`${prefix}fails`, `${prefix}down`];
  const before = state[fk] ?? 0;
  const fails = ok ? 0 : before + 1;
  const wasDown = Boolean(state[dk]);
  const down = ok ? false : wasDown || fails >= cfg.alert_after_failures;
  const alert = !wasDown && down ? "down" : wasDown && !down ? "up" : null;
  return { state: { ...state, [fk]: fails, [dk]: down }, alert, failsBefore: before };
}

/** Is the WhatsApp number still connected? Only the HTTP code and the template count leave this function (the
 * integration answers can carry the number and tokens). `ok` is true, false (a lost_status code) or null (unknown). */
export async function probeWhatsApp(base, path, headers, wa, timeoutS, fetcher = fetch) {
  try {
    const r = await fetcher(base + path, { headers, signal: AbortSignal.timeout(timeoutS * 1000) });
    let templates = null;
    if (r.status === 200) {
      const body = await r.json().catch(() => null);
      const list = Array.isArray(body) ? body : Array.isArray(body?.results) ? body.results : Array.isArray(body?.data) ? body.data : null;
      templates = list ? list.length : null;
    }
    return { http: r.status, ok: r.status === 200 ? true : wa.lost_status.includes(r.status) ? false : null, templates };
  } catch (e) {
    return { http: null, ok: null, templates: null, why: e?.name === "TimeoutError" ? "timeout" : "no answer" };
  }
}

/** The Kipps host and headers for the monitor, or null when no key is on this host. */
function kippsAccess(root, wa) {
  const p = join(root, wa.secrets);
  const key = existsSync(p) ? parseEnv(readFileSync(p, "utf8")).KIPPS_API_KEY : null;
  if (!key) return null;
  const k = readJson(join(root, "config/nod.json")).kipps;
  const sub = (v) => v.replace("{key}", key).replace("{org}", process.env.KIPPS_ORG_ID ?? "");
  const headers = Object.fromEntries(Object.entries(k.auth[0].headers).map(([h, v]) => [h, sub(v)]));
  return { base: (process.env.KIPPS_BASE_URL || k.base_url).replace(/\/$/, ""), headers };
}

/** Fill {name} slots; unknown slots stay as written. */
export const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

/** KEY=VALUE lines (the env_file format), no shell expansion. */
export function parseEnv(text) {
  const out = {};
  for (const line of text.split("\n")) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return out;
}

/** The crontab without the monitor's own line(s); null when there is nothing to remove. */
export function withoutMarker(crontab, marker) {
  const lines = crontab.split("\n");
  const kept = lines.filter((l) => !l.includes(marker));
  return kept.length === lines.length ? null : kept.join("\n");
}

/** One health check, reduced to what may be logged. */
export async function probe(url, timeoutS, fetcher = fetch) {
  const t0 = Date.now();
  try {
    const r = await fetcher(url, { signal: AbortSignal.timeout(timeoutS * 1000), headers: { "Cache-Control": "no-cache" } });
    let body = {};
    try {
      body = await r.json();
    } catch {
      body = {};
    }
    const ok = r.status === 200 && body.ok === true;
    return {
      ok,
      http: r.status,
      ms: Date.now() - t0,
      version: typeof body.version === "string" ? body.version : null,
      balance: typeof body.kipps?.balance === "number" ? body.kipps.balance : null,
      waiting: typeof body.waiting === "number" ? body.waiting : null,
      why: ok ? null : `HTTP ${r.status}`,
    };
  } catch (e) {
    return { ok: false, http: null, ms: Date.now() - t0, version: null, balance: null, waiting: null, why: e?.name === "TimeoutError" ? "timeout" : "no answer" };
  }
}

const readJson = (p, fallback) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fallback);

function writePrivate(p, text, append = false) {
  mkdirSync(dirname(p), { recursive: true });
  if (append) appendFileSync(p, text, { mode: 0o600 });
  else writeFileSync(p, text, { mode: 0o600 });
  chmodSync(p, 0o600);
}

/** One cron run. Returns the log line written (or null when idle/done), for tests. */
export async function run({ root, now, fetcher = fetch, notify, crontab }) {
  const cfg = readJson(join(root, "config/monitor.json"));
  const origin = readJson(join(root, "kit.config.json")).url.replace(/\/$/, "");
  const statePath = join(root, cfg.state);
  const state = readJson(statePath, {});
  const logLine = (o) => writePrivate(join(root, cfg.log), JSON.stringify({ t: new Date(now).toISOString(), ...o }) + "\n", true);
  const saveState = (s) => writePrivate(statePath, JSON.stringify(s, null, 2) + "\n");
  const what = phase(now, cfg, state);

  if (what === "watch") {
    const r = await probe(origin + cfg.health_path, cfg.timeout_s, fetcher);
    const { why, ...rest } = r;
    const line = { kind: "health", ...rest, ...(why ? { why } : {}) };
    logLine(line);
    const n = nextState(state, r.ok, cfg);
    saveState(n.state);
    const vars = { url: origin, path: cfg.health_path, fails: r.ok ? n.failsBefore : n.state.fails, why, until: cfg.watch_until };
    if (n.alert === "down") notify(fill(cfg.alerts.down, vars), "warn");
    if (n.alert === "up") notify(fill(cfg.alerts.up, vars), "info");
    const access = cfg.whatsapp ? kippsAccess(root, cfg.whatsapp) : null;
    if (access) {
      const w = await probeWhatsApp(access.base, cfg.whatsapp.path, access.headers, cfg.whatsapp, cfg.timeout_s, fetcher);
      line.wa = w;
      logLine({ kind: "whatsapp", ...w });
      if (w.ok !== null) {
        const m = nextState(n.state, w.ok, cfg.whatsapp, "wa_");
        saveState(m.state);
        const wv = { url: origin, path: cfg.whatsapp.path, http: w.http, templates: w.templates ?? 0 };
        if (m.alert === "down") notify(fill(cfg.alerts.wa_lost, wv), "warn");
        if (m.alert === "up") notify(fill(cfg.alerts.wa_back, wv), "info");
      }
    }
    return line;
  }
  const removeCron = (s) => {
    const current = crontab.read();
    const next = current === null ? null : withoutMarker(current, cfg.cron_marker);
    const removed = next !== null && crontab.write(next);
    logLine({ kind: "cron_removed", ok: removed });
    saveState({ ...s, cron_removed_at: new Date(now).toISOString() });
    return removed;
  };
  if (what === "end") return removeCron(state), null;
  if (what !== "purge") return null;

  const token = parseEnv(existsSync(join(root, cfg.secrets)) ? readFileSync(join(root, cfg.secrets), "utf8") : "").NOD_ADMIN_TOKEN;
  let line;
  if (!token) line = { kind: "purge", ok: false, http: null, why: "no admin token" };
  else {
    try {
      const r = await fetcher(origin + cfg.purge_path, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(cfg.timeout_s * 1000),
      });
      const body = await r.json().catch(() => ({}));
      const ok = r.status === 200 && body.ok === true;
      line = { kind: "purge", ok, http: r.status, escalations: body.escalations ?? null, followups: body.followups ?? null, learned: body.learned ?? null, ...(ok ? {} : { why: `HTTP ${r.status}` }) };
    } catch (e) {
      line = { kind: "purge", ok: false, http: null, why: e?.name === "TimeoutError" ? "timeout" : "no answer" };
    }
  }
  logLine(line);
  if (!line.ok) {
    notify(fill(cfg.alerts.purge_failed, line), "warn");
    return line;
  }
  const purged = { ...state, purged_at: new Date(now).toISOString() };
  saveState(purged);
  if (now >= Date.parse(cfg.watch_until)) removeCron(purged);
  notify(fill(cfg.alerts.purged, { ...line, until: cfg.watch_until }), "info");
  return line;
}

function hostCrontab(bin) {
  return {
    read() {
      const r = spawnSync(bin, ["-l"], { encoding: "utf8" });
      return r.status === 0 ? r.stdout : null;
    },
    write(text) {
      return spawnSync(bin, ["-"], { input: text.endsWith("\n") ? text : text + "\n" }).status === 0;
    },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = process.env.MONITOR_ROOT || join(dirname(fileURLToPath(import.meta.url)), "..");
  const now = process.env.MONITOR_NOW ? Date.parse(process.env.MONITOR_NOW) : Date.now();
  const cmd = process.env.NOTIFY_CMD || join(homedir(), "bin/notify.sh");
  const notify = (text, level) => {
    if (existsSync(cmd)) spawnSync(cmd, [text, level], { stdio: "ignore" });
    else console.error(`monitor: ${level}: ${text}`);
  };
  run({ root, now, notify, crontab: hostCrontab(process.env.MONITOR_CRONTAB || "crontab") })
    .then((line) => {
      if (line) console.log(JSON.stringify(line));
    })
    .catch((e) => {
      console.error("monitor:", e instanceof Error ? e.message : e);
      process.exit(1);
    });
}
