import { existsSync, readdirSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { laneOf, readBoard } from "@/src/board/read";
import { SUITE_FILE, suiteRecall } from "@/src/board/evidence";
import { decideByLink, optionsFor } from "@/src/escalation/decide";
import { signLink } from "@/src/escalation/links";
import { runFunction } from "@/src/kipps/functions";
import { deskCtx, ENV, GUEST, PRIMARY, settle } from "./kipps-fixture";
import { NOW } from "./pms-fixture";

// /board's read model (PRD §5.10): lanes, ladder position, KPIs, and what a public page must never carry. Lane sizes and the
// ask length are read from config, never pinned.

type Desk = ReturnType<typeof deskCtx>;

async function ask(d: Desk, until = "14:00", extra: Record<string, unknown> = {}) {
  const r = await runFunction(d.ctx, "request_action", {
    booking_code: "NOD-0001",
    type: "late_checkout",
    until_time: until,
    guest_lang: "en",
    ask_en: "late checkout please",
    tried: "none",
    phone: GUEST,
    ...extra,
  });
  await r.later?.();
  await settle();
  return r.body;
}

function decide(d: Desk, id: string) {
  const token = signLink({ escalation_id: id, manager_id: PRIMARY.id }, { secret: ENV.NOD_LINK_SECRET!, ttlMin: 120, now: d.ctx.now() }).token;
  const esc = d.ctx.store.get(id)!;
  return decideByLink(d.ctx, token, { outcome: "declined", reason: optionsFor(d.ctx, esc).reasons[0] });
}

describe("lanes", () => {
  test("an empty desk reads as empty lanes and unknown KPIs, not zeros", () => {
    const b = readBoard(deskCtx().ctx);
    expect(b.waiting).toEqual([]);
    expect(b.decided).toEqual([]);
    expect(b.settled).toEqual([]);
    expect(b.kpis.self.pct).toBeNull();
    expect(b.kpis.human_median_s).toBeNull();
  });

  test("a request sent to the manager waits, with its ladder and the next step's due time", async () => {
    const d = deskCtx();
    const body = await ask(d);
    expect(body.result).toBe("sent_to_manager");
    const b = readBoard(d.ctx);
    expect(b.waiting).toHaveLength(1);
    const it = b.waiting[0];
    expect(it.id).toBe(body.escalation_id);
    expect(it.ladder).toEqual(d.ctx.nod.sla.ladder.map((s) => s.action));
    expect(it.step).toBe(0);
    expect(it.next).toEqual({ action: d.ctx.nod.sla.ladder[0].action, due_at: d.ctx.store.get(it.id)!.next_due_at });
    expect(it.room).not.toBe("");
    expect(b.kpis.self).toEqual({ settled: 0, asked: 1, pct: 0 });
  });

  test("a decision moves it to decided with the person's seconds, and the median KPI follows", async () => {
    const d = deskCtx();
    const id = String((await ask(d)).escalation_id);
    d.clock.t += 42_000;
    const r = decide(d, id);
    expect(r.ok).toBe(true);
    if (r.ok) await r.later();
    const b = readBoard(d.ctx);
    expect(b.waiting).toEqual([]);
    expect(b.decided[0]).toMatchObject({ id, outcome: "declined", human_s: 42, next: null });
    expect(b.kpis.human_median_s).toBe(42);
    expect(b.kpis.human_n).toBe(1);
  });

  test("a request inside the rules is settled by the desk and counts toward the self-service share", async () => {
    const d = deskCtx();
    expect((await ask(d, "12:00")).result).toBe("done");
    await ask(d, "14:00", { booking_code: "NOD-0002" });
    const b = readBoard(d.ctx);
    expect(b.settled).toHaveLength(1);
    expect(b.settled[0]).toMatchObject({ type: "late_checkout", booking_code: "NOD-0001" });
    expect(b.kpis.self).toEqual({ settled: 1, asked: 1, pct: 50 });
  });

  test("drafts the agent is still filling are on no lane", () => {
    expect(laneOf({ state: "draft", outcome: null } as never)).toBeNull();
    expect(laneOf({ state: "incomplete", outcome: null } as never)).toBeNull();
    expect(laneOf({ state: "sent", outcome: null } as never)).toBe("waiting");
    expect(laneOf({ state: "closed", outcome: "declined" } as never)).toBe("decided");
  });

  test("lanes and the tail are cut at the configured lengths", async () => {
    const d = deskCtx({ nod: (n) => ({ ...n, board: { ...n.board, lane_max: 1, events_max: 3 } }) });
    await ask(d, "14:00");
    await ask(d, "14:00", { booking_code: "NOD-0002" });
    const b = readBoard(d.ctx);
    expect(b.waiting).toHaveLength(1);
    expect(b.events).toHaveLength(3);
    expect(b.last_event).toBe(d.ctx.log.count());
  });
});

describe("earlier test runs (Z9)", () => {
  test("requests last changed before board.archive_before leave the lanes for a closed group; KPIs and rows stay", async () => {
    const d = deskCtx();
    const old = await ask(d, "14:00");
    decide(d, String(old.escalation_id));
    await settle();
    d.clock.t += 60 * 60_000;
    const cut = new Date(d.clock.t).toISOString();
    d.clock.t += 60_000;
    const fresh = await ask(d, "14:00", { booking_code: "NOD-0002" });

    const open = readBoard(d.ctx);
    expect(open.archive).toBeNull();
    expect(open.decided.map((i) => i.id)).toContain(old.escalation_id);

    d.ctx.nod = { ...d.ctx.nod, board: { ...d.ctx.nod.board, archive_before: cut } };
    const b = readBoard(d.ctx);
    expect(b.decided.map((i) => i.id)).not.toContain(old.escalation_id);
    expect(b.waiting.map((i) => i.id)).toEqual([fresh.escalation_id]);
    expect(b.archive).toMatchObject({ before: cut, n: 1, unanswered: 0 });
    expect(b.archive?.items.map((i) => i.id)).toEqual([old.escalation_id]);
    expect(b.kpis).toEqual(open.kpis);
    expect(d.ctx.store.get(String(old.escalation_id))).toBeDefined();
  });

  test("a date still in the future archives nothing; once it has passed, the group is cut at lane_max but counts all", async () => {
    const at = (min: number) => new Date(NOW.getTime() + min * 60_000).toISOString();
    const d = deskCtx({ nod: (n) => ({ ...n, board: { ...n.board, lane_max: 1, archive_before: at(30) } }) });
    await ask(d, "14:00");
    await ask(d, "14:00", { booking_code: "NOD-0002" });
    expect(readBoard(d.ctx).archive).toBeNull();
    expect(readBoard(d.ctx).waiting).toHaveLength(1);
    d.clock.t += 31 * 60_000;
    const b = readBoard(d.ctx);
    expect(b.waiting).toEqual([]);
    expect(b.archive?.n).toBe(2);
    expect(b.archive?.items).toHaveLength(1);
  });

  test("an unanswered judge-mode request joins them after the set minutes, from either lane; a guest's own never does", async () => {
    const MIN = 30;
    const d = deskCtx({ nod: (n) => ({ ...n, board: { ...n.board, judge_unanswered_after_min: MIN } }) });
    const waiting = await ask(d, "14:00");
    const ended = await ask(d, "14:00", { booking_code: "NOD-0002" });
    // Nobody answered either: one stays decidable (no fallback given), one took its fallback.
    const expire = (id: unknown, outcome: string | null) =>
      d.ctx.db
        .prepare("UPDATE escalations SET state = 'expired', outcome = ?, next_due_at = NULL, updated_at = ? WHERE id = ?")
        .run(outcome, new Date(d.clock.t).toISOString(), String(id));
    expire(waiting.escalation_id, "stay_open");
    expire(ended.escalation_id, "declined");
    const lanes = () => {
      const b = readBoard(d.ctx);
      return { waiting: b.waiting.length, decided: b.decided.length, archive: b.archive };
    };
    d.clock.t += 24 * 60 * 60_000;
    expect(lanes()).toEqual({ waiting: 1, decided: 1, archive: null });

    d.ctx.db.prepare("UPDATE escalations SET fast_clock = 1, updated_at = ?").run(new Date(d.clock.t).toISOString());
    d.clock.t += MIN * 60_000 - 1;
    expect(lanes()).toEqual({ waiting: 1, decided: 1, archive: null });
    d.clock.t += 1;
    const kpis = readBoard(d.ctx).kpis;
    expect(lanes()).toMatchObject({ waiting: 0, decided: 0, archive: { before: null, after_min: MIN, n: 2, unanswered: 2 } });
    expect(kpis.self.asked).toBe(2);
  });
});

describe("public page", () => {
  test("every row is a plain object (React refuses null-prototype rows from node:sqlite on a client component)", async () => {
    const d = deskCtx();
    expect((await ask(d, "12:00")).result).toBe("done");
    await ask(d, "14:00", { booking_code: "NOD-0002" });
    const b = readBoard(d.ctx);
    for (const row of [...b.events, ...b.settled, ...b.waiting]) expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
  });

  test("no phone number, guest wording or name leaves the read model; the ask is masked and clipped", async () => {
    const d = deskCtx();
    const long = `call me on ${GUEST} ` + "x".repeat(400);
    await ask(d, "14:00", { ask_en: long, guest_text: "mera naam Sharma hai" });
    const json = JSON.stringify(readBoard(d.ctx));
    expect(json).not.toContain(GUEST);
    expect(json).not.toContain("Sharma");
    expect(readBoard(d.ctx).waiting[0].ask.length).toBeLessThanOrEqual(d.ctx.nod.board.ask_chars);
  });
});

describe("suite recall", () => {
  test("comes from the bundled evidence file", () => {
    const r = suiteRecall();
    expect(r).not.toBeNull();
    expect(r!.escalated).toBeLessThanOrEqual(r!.must);
    expect(existsSync(SUITE_FILE)).toBe(true);
  });

  test("the bundled file is the newest offline suite run in evidence/suite", () => {
    const newest = readdirSync("evidence/suite").filter((f) => /^offline-\d+\.json$/.test(f)).sort().at(-1);
    expect(SUITE_FILE).toBe(`evidence/suite/${newest}`);
  });
});
