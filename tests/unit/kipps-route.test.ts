import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { settings } from "@/src/config/load";
import { ENV } from "./kipps-fixture";

// The real route handlers on a temporary data folder: the secret path, the JSON contract, /api/health, and the p95 latency of
// every function measured end to end in the handler (PRD §5.2: Kipps waits at most 5 s; our budget is functions.p95_ms).
// Kipps itself is never called: no key is set and no manager is listed, so no card leaves the process.

const RUNS = 60;
type Route = typeof import("@/app/api/kipps/[secret]/[fn]/route");
let route: Route;
let health: typeof import("@/app/api/health/route");

beforeAll(async () => {
  Object.assign(process.env, {
    NOD_DATA_DIR: mkdtempSync(join(tmpdir(), "nod-route-")),
    NOD_FN_SECRET: ENV.NOD_FN_SECRET,
    NOD_LINK_SECRET: ENV.NOD_LINK_SECRET,
    NOD_MANAGERS: "[]",
    NOD_SLA: "off",
  });
  delete process.env.KIPPS_API_KEY;
  route = await import("@/app/api/kipps/[secret]/[fn]/route");
  health = await import("@/app/api/health/route");
});

async function call(fn: string, body: unknown, secret = ENV.NOD_FN_SECRET!) {
  const req = new Request(`https://nod.invalid/api/kipps/x/${fn}`, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
  const res = await route.POST(req, { params: Promise.resolve({ secret, fn }) });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

const p95 = (ms: number[]) => [...ms].sort((a, b) => a - b)[Math.ceil(ms.length * 0.95) - 1];

describe("route", () => {
  test("a wrong secret looks like a missing page; bad JSON → 400", async () => {
    expect((await call("judge_mode", {}, "wrong-secret")).status).toBe(404);
    const req = new Request("https://nod.invalid/api/kipps/x/judge_mode", { method: "POST", body: "{not json" });
    expect((await route.POST(req, { params: Promise.resolve({ secret: ENV.NOD_FN_SECRET!, fn: "judge_mode" }) })).status).toBe(400);
  });

  test("a method other than POST answers 405 and leaves one log line naming the method and function (D77)", async () => {
    const lines: string[] = [];
    const warn = console.warn;
    console.warn = (m: unknown) => void lines.push(String(m));
    try {
      const res = await route.GET(new Request("https://nod.invalid/api/kipps/x/manager_cards"), { params: Promise.resolve({ secret: ENV.NOD_FN_SECRET!, fn: "manager_cards" }) });
      expect(res.status).toBe(405);
      expect(res.headers.get("allow")).toBe("POST");
    } finally {
      console.warn = warn;
    }
    expect(lines).toEqual(["nod: function call with method GET (only POST is served): manager_cards"]);
    expect(lines.join("")).not.toContain(ENV.NOD_FN_SECRET!);
  });

  test("manager_cards answers like manager_inbox: no listed manager here, so an unknown number is served as a guest", async () => {
    const r = await call("manager_cards", { phone: ["+91", "90000", "00042"].join(" ") });
    expect(r.status).toBe(200);
    expect(r.body.result).toBe((await call("manager_inbox", { phone: ["+91", "90000", "00042"].join(" ") })).body.result);
  });

  test("/api/health: 200, the desk reads its data, no secret in the answer", async () => {
    const res = health.GET();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ ok: true, db: true, kipps: { configured: false } });
    expect(JSON.stringify(body)).not.toContain(ENV.NOD_LINK_SECRET!);
  });

  test(`p95 of each function over ${RUNS} calls is within functions.p95_ms`, async () => {
    const j = await call("judge_mode", { lang: "en" });
    const code = String(j.body.booking_code);
    const last = String(j.body.last_name);
    const bodies: Record<string, (i: number) => unknown> = {
      lookup_booking: () => ({ booking_code: code, last_name: last }),
      answer_lookup: (i) => ({ question_en: i % 2 ? "When is breakfast served?" : "Can I bring a dog?" }),
      request_action: (i) => ({ type: "late_checkout", booking_code: code, until_time: i % 2 ? "12:00" : "", lang: "en" }),
      check_status: () => ({ booking_code: code }),
      judge_mode: () => ({ lang: "en" }),
    };
    const report: string[] = [];
    for (const [fn, body] of Object.entries(bodies)) {
      const ms: number[] = [];
      for (let i = 0; i < RUNS; i++) {
        const t0 = performance.now();
        const r = await call(fn, body(i));
        ms.push(performance.now() - t0);
        expect(r.status, `${fn} #${i}`).toBeLessThan(500);
      }
      report.push(`${fn}=${p95(ms).toFixed(1)}ms`);
      expect(p95(ms), fn).toBeLessThanOrEqual(settings.nod.functions.p95_ms);
    }
    // One line in the CI log, read by the P7 evidence.
    console.log(`kipps functions p95 (n=${RUNS} each, limit ${settings.nod.functions.p95_ms} ms): ${report.join(" ")}`);
    // 5 × RUNS calls in a row: the limit under test is the p95 above, not vitest's 5 s default for the whole loop.
  }, 60_000);
});
