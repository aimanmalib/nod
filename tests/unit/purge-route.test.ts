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
let board: typeof import("@/src/board/read");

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
  board = await import("@/src/board/read");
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
    ctx.phones.set(esc.id, ["+91", "90000", "00077"].join(""));

    const r = await post();
    expect(r.status).toBe(200);
    expect(r.cache).toBe("no-store");
    expect(r.body).toMatchObject({ ok: true });
    expect(r.body.escalations).toBeGreaterThanOrEqual(2);
    expect(r.body.learned).toBeGreaterThanOrEqual(1);
    expect(r.body.phones).toBeGreaterThanOrEqual(1);
    expect(ctx.phones.get(esc.id)).toBeUndefined();

    const after = ctx.store.get(esc.id)!;
    expect({ guest_text: after.guest_text, ask_en: after.ask_en, tried: after.tried }).toEqual({ guest_text: "", ask_en: "", tried: "" });
    expect({ type: after.type, priority: after.priority, state: after.state }).toEqual({ type: esc.type, priority: esc.priority, state: esc.state });
    expect(ctx.learn.active().some((a) => a.id === taught.id)).toBe(false);
    const row = ctx.db.prepare("SELECT question_en, answer_en, revoked_by FROM learned_answers WHERE id = ?").get(taught.id) as any;
    expect(row).toEqual({ question_en: "", answer_en: "", revoked_by: "retention" });
    expect(ctx.db.prepare("SELECT COUNT(*) AS n FROM events WHERE kind = 'retention.purged'").get()).toEqual({ n: 1 });

    expect((await post()).body).toMatchObject({ ok: true, escalations: 0, learned: 0, followups: 0, phones: 0 });
  });

  test("typed text inside fields and follow-up slots is wiped too, so the board shows nothing a judge typed", async () => {
    const ctx = desk.nodContext();
    const q = ctx.store.open({
      type: "unknown_question", priority: "P3", dedupe_key: "purge-c",
      fields: { question_en: "SECRET judge question", topic: "pool" },
    });
    const c = ctx.store.open({
      type: "complaint_compensation", priority: "P2", dedupe_key: "purge-d",
      fields: { issue: "SECRET issue", ask: "SECRET ask", severity: "high", amount: 40, currency: "INR" },
    });
    expect(board.item(ctx, q).ask).toBe("SECRET judge question");
    const sent = ctx.outbox.queue({ escalation_id: q.id, action: "remind", kind: "template", recipient: { kind: "manager", id: PRIMARY.id }, template_name: "t", params: ["SECRET judge question", "x"] });
    ctx.outbox.ack(sent.id, true);
    const waiting = ctx.outbox.queue({ escalation_id: c.id, action: "remind", kind: "template", recipient: { kind: "manager", id: PRIMARY.id }, template_name: "t", params: ["SECRET issue"] });

    const r = await post();
    expect(r.body).toMatchObject({ ok: true, followups: 2 });
    expect(r.body.escalations).toBeGreaterThanOrEqual(2);

    const q2 = ctx.store.get(q.id)!;
    const c2 = ctx.store.get(c.id)!;
    expect(q2.fields).toEqual({ question_en: "", topic: "pool" });
    expect(c2.fields).toEqual({ issue: "", ask: "", severity: "high", amount: 40, currency: "INR" });
    expect(board.item(ctx, q2).ask).toBe("");
    expect(board.item(ctx, c2).ask).toBe("");
    expect(ctx.outbox.get(sent.id)).toMatchObject({ params: ["", ""], ack_status: "sent" });
    expect(ctx.outbox.get(waiting.id)).toMatchObject({ params: [""], ack_status: "failed", ack_detail: "purged" });
    expect(ctx.outbox.open(50).some((i) => i.id === waiting.id)).toBe(false);
    expect(JSON.stringify(ctx.db.prepare("SELECT * FROM escalations").all())).not.toContain("SECRET");
    expect(JSON.stringify(ctx.db.prepare("SELECT * FROM followup_outbox").all())).not.toContain("SECRET");

    expect((await post()).body).toMatchObject({ ok: true, escalations: 0, learned: 0, followups: 0 });
  });
});
