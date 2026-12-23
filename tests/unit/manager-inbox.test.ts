import { describe, expect, test } from "vitest";
import { codeFor } from "@/src/escalation/reply-code";
import { runFunction } from "@/src/kipps/functions";
import { callsSince } from "@/src/live/calls";
import { summariseS1 } from "@/src/live/s1";
import { deskCtx, GUEST, phone, PRIMARY } from "./kipps-fixture";

// manager_inbox (JG4, D36): a listed manager who writes to the bot gets the waiting cards with links signed for them; anyone
// else gets nothing about other guests. Spike S1 counts, per call, whether a number arrived — never the number.

const ASKS = {
  late: { type: "late_checkout", until_time: "14:00", ask_en: "check out at 14:00" },
  move: { type: "room_move", reason: "ac", desired_room_type: "deluxe", ask_en: "move me" },
};

async function escalate(ctx: Parameters<typeof runFunction>[0], ask: keyof typeof ASKS = "late") {
  const r = await runFunction(ctx, "request_action", { booking_code: "NOD-0001", tried: "none", guest_lang: "en", phone: GUEST, ...ASKS[ask] });
  expect(r.body.result, JSON.stringify(r.body)).toBe("sent_to_manager");
  await r.later?.();
  return r;
}

describe("manager_inbox", () => {
  test("a listed manager gets every waiting request, oldest first, with a link signed for them", async () => {
    const { ctx } = deskCtx({ nod: (n) => ({ ...n, manager_inbox: { ...n.manager_inbox, links: true } }) });
    const a = await escalate(ctx);
    const r = await runFunction(ctx, "manager_inbox", { phone: PRIMARY.phone });
    expect(r.body).toMatchObject({ ok: true, result: "listed", count: 1, total: 1, escalation_ids: [a.body.escalation_id] });
    const reply = String(r.body.reply);
    expect(reply).toContain(ctx.nod.links.path);
    expect(reply).toContain("NOD-0001");
    expect(reply.split("\n")).toHaveLength(2);
  });

  test("the sender is matched on digits, so spaces and dashes in the number still count", async () => {
    const { ctx } = deskCtx();
    await escalate(ctx);
    const spaced = PRIMARY.phone.replace(/(\d{5})(\d{3})/, "$1 $2-");
    expect((await runFunction(ctx, "manager_inbox", { phone: spaced })).body.result).toBe("listed");
  });

  test("a guest, or a call with no number, learns nothing about other requests", async () => {
    const { ctx } = deskCtx();
    await escalate(ctx);
    for (const [input, result] of [[{ phone: GUEST }, "not_manager"], [{}, "no_phone"]] as const) {
      const r = await runFunction(ctx, "manager_inbox", input);
      expect(r.body).toEqual({ ok: true, result });
    }
  });

  test("nothing waiting = the config's sentence; more than max_cards = the oldest ones and a count of the rest", async () => {
    const { ctx } = deskCtx({ nod: (n) => ({ ...n, manager_inbox: { ...n.manager_inbox, max_cards: 1 } }) });
    expect((await runFunction(ctx, "manager_inbox", { phone: PRIMARY.phone })).body).toMatchObject({ result: "none", reply: ctx.nod.manager_inbox.none });
    const first = await escalate(ctx, "late");
    await escalate(ctx, "move");
    const r = await runFunction(ctx, "manager_inbox", { phone: PRIMARY.phone });
    expect(r.body).toMatchObject({ result: "listed", count: 1, total: 2, escalation_ids: [first.body.escalation_id] });
    expect(String(r.body.reply).split("\n").at(-1)).toBe(ctx.nod.manager_inbox.more.replace("{more}", "1"));
  });
});

describe("old judge-mode requests do not hide a waiting guest (live, 23 December, D153)", () => {
  const AFTER = 30;
  const desk = () => deskCtx({ nod: (n) => ({ ...n, manager_inbox: { ...n.manager_inbox, max_cards: 1 }, board: { ...n.board, judge_unanswered_after_min: AFTER } }) });
  type D = ReturnType<typeof desk>;
  const list = async (d: D) => (await runFunction(d.ctx, "manager_inbox", { phone: PRIMARY.phone })).body;
  const runOut = async (d: D, id: string) => {
    for (let i = 0; i < 60 && d.ctx.store.get(id)!.state !== "expired"; i++) {
      d.clock.t += 60_000;
      await d.ctx.sla.tick();
    }
    expect(d.ctx.store.get(id)!.state).toBe("expired");
  };
  const refund = (extra: Record<string, unknown>) => ({ type: "refund", amount: 2500, currency: "INR", reason: "tour cancelled", ask_en: "refund", tried: "none", guest_lang: "en", ...extra });
  const judged = async (d: D) => {
    await runFunction(d.ctx, "judge_mode", { lang: "en", phone: GUEST });
    const id = String((await runFunction(d.ctx, "request_action", refund({ phone: GUEST }))).body.escalation_id);
    await runOut(d, id);
    return id;
  };

  test("a judge-mode request that ran out leaves the list after the board's minutes, not before", async () => {
    const d = desk();
    const id = await judged(d);
    expect(await list(d)).toMatchObject({ result: "listed", escalation_ids: [id] });
    d.clock.t += AFTER * 60_000;
    expect(await list(d)).toMatchObject({ result: "none", total: 0 });
  });

  test("a guest still on the clock comes before an older one that ran out, and the older one stays", async () => {
    const d = desk();
    const old = String((await runFunction(d.ctx, "request_action", refund({ booking_code: "NOD-0001", phone: GUEST }))).body.escalation_id);
    await runOut(d, old);
    const now = String((await escalate(d.ctx, "move")).body.escalation_id);
    expect(await list(d)).toMatchObject({ count: 1, total: 2, escalation_ids: [now] });
  });
});

describe("manager_inbox.links (T18, D139)", () => {
  const list = async (links: boolean) => {
    const { ctx } = deskCtx({ nod: (n) => ({ ...n, manager_inbox: { ...n.manager_inbox, links } }) });
    const a = await escalate(ctx);
    const r = await runFunction(ctx, "manager_inbox", { phone: PRIMARY.phone });
    const esc = ctx.store.get(String(a.body.escalation_id))!;
    const code = codeFor(esc, { secret: ctx.secret, digits: ctx.nod.decide_reply.code_digits, ttlMin: ctx.nod.links.ttl_min });
    return { ctx, r, reply: String(r.body.reply), code };
  };

  test("true: each line has its decision link and its code", async () => {
    const { ctx, reply, code } = await list(true);
    expect(reply).toContain(`${ctx.origin}${ctx.nod.links.path}`);
    expect(reply).toContain(code);
  });

  test("false: the same requests are listed, and nothing in the answer can decide one", async () => {
    const { ctx, r, reply, code } = await list(false);
    expect(r.body).toMatchObject({ result: "listed", count: 1, total: 1 });
    expect(reply).toContain("NOD-0001");
    expect(JSON.stringify(r.body)).not.toContain(ctx.nod.links.path);
    expect(JSON.stringify(r.body)).not.toContain("http");
    expect(reply).not.toContain(code);
    expect(reply).not.toMatch(/\{\w+\}/);
  });
});

describe("spike S1 (function_calls.sender)", () => {
  test("each call keeps the class of the number it carried, never the number", async () => {
    const { ctx } = deskCtx();
    const start = ctx.now().toISOString();
    await runFunction(ctx, "lookup_booking", { booking_code: "NOD-0002", last_name: "x" });
    await runFunction(ctx, "lookup_booking", { booking_code: "NOD-0002", last_name: "x", phone: GUEST });
    await runFunction(ctx, "manager_inbox", { phone: PRIMARY.phone });
    const rows = callsSince(ctx.db, start);
    expect(rows.map((r) => r.sender)).toEqual(["none", "other", "manager"]);
    expect(JSON.stringify(rows)).not.toContain(phone("").slice(3, 8));
    expect(summariseS1(rows)).toMatchObject({ calls: 3, with_phone: 2, manager: 1, passed: true });
  });

  test("no calls = not judged; calls without a number = failed; rows from before migration 9 are not counted", () => {
    expect(summariseS1([]).passed).toBeNull();
    expect(summariseS1([{ fn: "x", sender: null }]).passed).toBeNull();
    expect(summariseS1([{ fn: "x", sender: "none" }]).passed).toBe(false);
  });
});
