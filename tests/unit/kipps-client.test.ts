import { describe, expect, test } from "vitest";
import { settings } from "@/src/config/load";
import { BudgetGuard } from "@/src/kipps/budget";
import { findBalance, KippsClient, type Template } from "@/src/kipps/client";
import { ENV, fakeKipps, GUEST } from "./kipps-fixture";

// The Kipps client against a fake Kipps: auth ladder (S0), retries, the 402 guard (PRD §5.8), and the key never leaking.

const env = { baseUrl: ENV.KIPPS_BASE_URL, apiKey: ENV.KIPPS_API_KEY, orgId: ENV.KIPPS_ORG_ID };
const k = settings.nod.kipps;
const msg: Template = { to: GUEST, template_name: "nod_request_status_en", parameters: { body: ["esc_x", "text"] } };
const client = (reply: Parameters<typeof fakeKipps>[0], guard = new BudgetGuard(settings.budget)) => {
  const f = fakeKipps(reply);
  return { c: new KippsClient(k, env, guard, f.fetcher), calls: f.calls, guard };
};

describe("auth ladder (S0)", () => {
  test("a 401 on the first style moves to the next; the style that worked is kept for the next call", async () => {
    const second = k.auth[1];
    const { c, calls } = client((call) => (Object.keys(call.headers).some((h) => h in second.headers && !(h in k.auth[0].headers)) ? Response.json({}) : new Response(null, { status: 401 })));
    const r = await c.sendTemplate(msg, "judge_whatsapp");
    expect(r).toMatchObject({ ok: true, auth: second.name, attempts: 1 });
    expect(calls).toHaveLength(2);
    await c.sendTemplate(msg, "judge_whatsapp");
    expect(calls).toHaveLength(3);
    expect(c.auth).toBe(second.name);
  });

  test("every style refused → unauthorized, without retrying", async () => {
    const { c, calls } = client(() => new Response(null, { status: 403 }));
    expect(await c.sendTemplate(msg, "judge_whatsapp")).toMatchObject({ ok: false, reason: "unauthorized", status: 403 });
    expect(calls).toHaveLength(k.auth.length);
  });

  test("headers carry the key and org from the env; the body is the send-template shape", async () => {
    const { c, calls } = client(() => Response.json({}));
    await c.sendTemplate(msg, "judge_whatsapp");
    expect(calls[0].url).toBe(`${env.baseUrl}${k.paths.send_template}`);
    expect(Object.values(calls[0].headers).join(" ")).toContain(env.apiKey);
    expect(calls[0].body).toEqual(msg);
  });
});

describe("retries", () => {
  test("a 5xx is retried up to send_template_attempts, then reported unavailable", async () => {
    const { c, calls } = client(() => new Response(null, { status: 502 }));
    expect(await c.sendTemplate(msg, "judge_whatsapp")).toMatchObject({ ok: false, reason: "unavailable", attempts: k.send_template_attempts });
    expect(calls).toHaveLength(k.send_template_attempts);
  });

  test("a network error then a success → ok on attempt 2", async () => {
    const { c } = client((_, n) => {
      if (n === 1) throw new Error("socket hang up");
      return Response.json({});
    });
    const r = await c.sendTemplate(msg, "judge_whatsapp");
    if (k.send_template_attempts >= 2) expect(r).toMatchObject({ ok: true, attempts: 2 });
    else expect(r.ok).toBe(false);
  });

  test("a 400 is final: no retry", async () => {
    const { c, calls } = client(() => new Response(null, { status: 400 }));
    expect(await c.sendTemplate(msg, "judge_whatsapp")).toMatchObject({ ok: false, reason: "rejected", status: 400 });
    expect(calls).toHaveLength(1);
  });

  test("without KIPPS_BASE_URL the host measured in S0 (config) is used", async () => {
    const f = fakeKipps(() => Response.json({}));
    const c = new KippsClient(k, { apiKey: env.apiKey }, new BudgetGuard(settings.budget), f.fetcher);
    await c.credentialTest();
    expect(f.calls[0].url).toBe(`${k.base_url}${k.paths.credential_test}`);
  });

  test("no key → not_configured, nothing is sent", async () => {
    const f = fakeKipps();
    const c = new KippsClient(k, {}, new BudgetGuard(settings.budget), f.fetcher);
    expect(await c.sendTemplate(msg, "judge_whatsapp")).toMatchObject({ ok: false, reason: "not_configured" });
    expect(f.calls).toHaveLength(0);
  });
});

describe("credit guard (PRD §5.8)", () => {
  const b = settings.budget;
  const stop = b.guard.stops[0];
  const keep = b.guard.keeps[0];

  test("402 Insufficient credits → zero balance recorded; stoppable uses are refused without a call, judge WhatsApp still goes", async () => {
    const readings: number[] = [];
    const guard = new BudgetGuard(b, (r) => readings.push(r.balance));
    const { c, calls } = client((_, n) => (n === 1 ? Response.json({ detail: "Insufficient credits" }, { status: 402 }) : Response.json({})), guard);
    expect(await c.sendTemplate(msg, stop)).toMatchObject({ ok: false, reason: "insufficient_credits", status: 402, attempts: 1 });
    expect(readings).toEqual([0]);
    expect(await c.sendTemplate(msg, stop)).toMatchObject({ ok: false, reason: "budget" });
    expect(calls).toHaveLength(1);
    expect(await c.sendTemplate(msg, keep)).toMatchObject({ ok: true });
  });

  test("the floor is the judge reserve plus the margin: at the floor stops, one above passes", () => {
    const guard = new BudgetGuard(b);
    const floor = b.judge_reserve + b.guard.margin_above_reserve;
    expect(guard.floor).toBe(floor);
    guard.record(floor + 1, "wallet");
    expect(guard.allow(stop)).toEqual({ ok: true });
    guard.record(floor, "wallet");
    expect(guard.allow(stop)).toMatchObject({ ok: false, reason: "below_reserve", floor });
    expect(guard.allow(keep)).toEqual({ ok: true });
  });

  test("a wallet reading is parsed and recorded with the guard", async () => {
    const { c, guard } = client(() => Response.json({ data: { credits: "742" } }));
    expect(await c.wallet()).toMatchObject({ ok: true, data: { balance: 742 } });
    expect(guard.reading).toMatchObject({ balance: 742, source: "wallet" });
    expect(findBalance({ nothing: "here" })).toBeNull();
  });
});

test("the API key never appears in a result", async () => {
  for (const status of [200, 400, 401, 402, 500]) {
    const { c } = client(() => (status === 200 ? Response.json({}) : new Response(null, { status })));
    const r = await c.sendTemplate(msg, "judge_whatsapp");
    expect(JSON.stringify(r)).not.toContain(env.apiKey);
  }
});
