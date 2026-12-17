import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { ENV, PRIMARY } from "./kipps-fixture";

// The contract n8n/nod-follow-up.json relies on: GET /api/followup/due and POST /api/followup/ack, on the real route handlers
// over a temporary data folder. Kipps is never called (no key), the SLA timer is off; the test queues one step by hand.

const TOKEN = "admin-token-for-tests-only-abcdefghijklmnop";
let due: typeof import("@/app/api/followup/due/route");
let ack: typeof import("@/app/api/followup/ack/route");
let desk: typeof import("@/src/kipps/desk");

beforeAll(async () => {
  Object.assign(process.env, {
    NOD_DATA_DIR: mkdtempSync(join(tmpdir(), "nod-followup-")),
    NOD_FN_SECRET: ENV.NOD_FN_SECRET,
    NOD_LINK_SECRET: ENV.NOD_LINK_SECRET,
    NOD_ADMIN_TOKEN: TOKEN,
    NOD_MANAGERS: JSON.stringify([PRIMARY]),
    NOD_SLA: "off",
  });
  delete process.env.KIPPS_API_KEY;
  due = await import("@/app/api/followup/due/route");
  ack = await import("@/app/api/followup/ack/route");
  desk = await import("@/src/kipps/desk");
});

const auth = (token = TOKEN) => ({ Authorization: `Bearer ${token}` });

async function getDue(headers: Record<string, string> = auth()) {
  const res = await due.GET(new Request("https://nod.invalid/api/followup/due", { headers }));
  return { status: res.status, cache: res.headers.get("cache-control"), body: (await res.json()) as any };
}

async function postAck(body: unknown, headers: Record<string, string> = auth()) {
  const req = new Request("https://nod.invalid/api/followup/ack", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const res = await ack.POST(req);
  return { status: res.status, body: (await res.json()) as any };
}

function queueOne() {
  const ctx = desk.nodContext();
  const esc = ctx.store.open({ type: "refund", priority: "P2", dedupe_key: `test-${Math.random()}` });
  return ctx.outbox.queue({
    escalation_id: esc.id,
    action: "remind_primary",
    kind: "template",
    recipient: { kind: "manager", id: PRIMARY.id },
    template_name: "nod_manager_card_en",
    params: ["a", "b"],
  });
}

describe("follow-up routes", () => {
  test("no token or a wrong token looks like a missing page", async () => {
    expect((await getDue({})).status).toBe(404);
    expect((await getDue(auth("wrong-token-wrong-token-wrong-token"))).status).toBe(404);
    expect((await postAck({ id: "fu_aaaaaaaaaaaaaaaa", ok: true }, {})).status).toBe(404);
  });

  test("due lists a queued step with the manager's number, never cached", async () => {
    const item = queueOne();
    const r = await getDue();
    expect(r.status).toBe(200);
    expect(r.cache).toBe("no-store");
    expect(r.body.ok).toBe(true);
    expect(["server", "n8n"]).toContain(r.body.runner);
    const step = r.body.items.find((s: any) => s.id === item.id);
    expect(step).toMatchObject({ action: "remind_primary", kind: "template", to: PRIMARY.phone, template_name: "nod_manager_card_en", parameters: { body: ["a", "b"] } });
  });

  test("ack is idempotent and removes the step from due", async () => {
    const item = queueOne();
    const first = await postAck({ id: item.id, ok: true });
    expect(first).toEqual({ status: 200, body: { ok: true, id: item.id, status: "sent", already: false } });
    const again = await postAck({ id: item.id, ok: false, detail: "retry" });
    expect(again).toEqual({ status: 200, body: { ok: true, id: item.id, status: "sent", already: true } });
    expect((await getDue()).body.items.some((s: any) => s.id === item.id)).toBe(false);
  });

  test("bad bodies are 400, an unknown step is 404", async () => {
    expect((await postAck("{not json")).status).toBe(400);
    expect((await postAck({ id: "fu_aaaaaaaaaaaaaaaa" })).status).toBe(400);
    expect((await postAck({ id: "../../etc", ok: true })).status).toBe(400);
    expect((await postAck({ id: "fu_aaaaaaaaaaaaaaaa", ok: true })).status).toBe(404);
  });
});
