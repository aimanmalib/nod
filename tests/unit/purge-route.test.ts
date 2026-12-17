import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { ENV, PRIMARY } from "./kipps-fixture";

// POST /api/admin/purge (PRD §5.11): the hourly host monitor wipes guest and judge text once after the results. Real route
// handler over a temporary data folder; Kipps is never called.

const TOKEN = "admin-token-for-tests-only-abcdefghijklmnop";
let purge: typeof import("@/app/api/admin/purge/route");
let desk: typeof import("@/src/kipps/desk");

beforeAll(async () => {
  Object.assign(process.env, {
    NOD_DATA_DIR: mkdtempSync(join(tmpdir(), "nod-purge-")),
    NOD_FN_SECRET: ENV.NOD_FN_SECRET,
    NOD_LINK_SECRET: ENV.NOD_LINK_SECRET,
    NOD_ADMIN_TOKEN: TOKEN,
    NOD_MANAGERS: JSON.stringify([PRIMARY]),
    NOD_SLA: "off",
  });
  delete process.env.KIPPS_API_KEY;
  purge = await import("@/app/api/admin/purge/route");
  desk = await import("@/src/kipps/desk");
});

async function post(token: string | null = TOKEN) {
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await purge.POST(new Request("https://nod.invalid/api/admin/purge", { method: "POST", headers }));
  return { status: res.status, cache: res.headers.get("cache-control"), body: (await res.json()) as any };
}

describe("judge data purge", () => {
  test("no token or a wrong token looks like a missing page and changes nothing", async () => {
    const ctx = desk.nodContext();
    const esc = ctx.store.open({ type: "refund", priority: "P2", dedupe_key: "purge-a", guest_text: "kept until purge" });
    expect((await post(null)).status).toBe(404);
    expect((await post("wrong-token-wrong-token-wrong-token")).status).toBe(404);
    expect(ctx.store.get(esc.id)?.guest_text).toBe("kept until purge");
  });

  test("wipes typed text, keeps the request's shape, revokes learned answers; a second run changes nothing", async () => {
    const ctx = desk.nodContext();
    const esc = ctx.store.open({ type: "late_checkout", priority: "P2", dedupe_key: "purge-b", guest_text: "a judge typed this", ask_en: "ask", tried: "tried" });
    const taught = ctx.learn.teach({ question_en: "Is there a rooftop pool?", answer_en: "No, a courtyard.", by: "duty" });
    expect(ctx.learn.active().some((a) => a.id === taught.id)).toBe(true);

    const r = await post();
    expect(r.status).toBe(200);
    expect(r.cache).toBe("no-store");
    expect(r.body).toMatchObject({ ok: true });
    expect(r.body.escalations).toBeGreaterThanOrEqual(2);
    expect(r.body.learned).toBeGreaterThanOrEqual(1);

    const after = ctx.store.get(esc.id)!;
    expect({ guest_text: after.guest_text, ask_en: after.ask_en, tried: after.tried }).toEqual({ guest_text: "", ask_en: "", tried: "" });
    expect({ type: after.type, priority: after.priority, state: after.state }).toEqual({ type: esc.type, priority: esc.priority, state: esc.state });
    expect(ctx.learn.active().some((a) => a.id === taught.id)).toBe(false);
    const row = ctx.db.prepare("SELECT question_en, answer_en, revoked_by FROM learned_answers WHERE id = ?").get(taught.id) as any;
    expect(row).toEqual({ question_en: "", answer_en: "No, a courtyard.", revoked_by: "retention" });
    expect(ctx.db.prepare("SELECT COUNT(*) AS n FROM events WHERE kind = 'retention.purged'").get()).toEqual({ n: 1 });

    expect((await post()).body).toMatchObject({ ok: true, escalations: 0, learned: 0 });
  });
});
