import { describe, expect, test } from "vitest";
import { csatTemplate, scheduleCsat, tickCsat } from "@/src/csat/runner";
import { CsatStore, median, parseScore } from "@/src/csat/store";
import { decideByLink, optionsFor } from "@/src/escalation/decide";
import { signLink } from "@/src/escalation/links";
import { runFunction } from "@/src/kipps/functions";
import { CONTACTS, deskCtx, ENV, GUEST, PRIMARY, settle } from "./kipps-fixture";

// The satisfaction question after a request closes (PRD §3.2 G-c, D-N18): scheduled with the close, sent once through
// nod_csat_<lang> when due (also after a restart), and the guest's 1–5 answer saved by record_csat on the contact. The delay is
// read from config, never pinned: the tests move the clock by whatever csat.delay_min says.

type Desk = ReturnType<typeof deskCtx>;

async function closed(d: Desk, lang = "en", phone: string | null = GUEST) {
  const r = await runFunction(d.ctx, "request_action", {
    booking_code: "NOD-0001",
    type: "late_checkout",
    until_time: "14:00",
    guest_lang: lang,
    ask_en: "late checkout",
    tried: "none",
    ...(phone ? { phone } : {}),
  });
  expect(r.body.result).toBe("sent_to_manager");
  await r.later?.();
  const id = String(r.body.escalation_id);
  const token = signLink({ escalation_id: id, manager_id: PRIMARY.id }, { secret: ENV.NOD_LINK_SECRET!, ttlMin: 120, now: d.ctx.now() }).token;
  const esc = d.ctx.store.get(id)!;
  const decided = decideByLink(d.ctx, token, { outcome: "declined", reason: optionsFor(d.ctx, esc).reasons[0] });
  expect(decided.ok).toBe(true);
  if (decided.ok) await decided.later();
  return id;
}

const delayMs = (d: Desk) => d.ctx.nod.csat.delay_min * 60_000;
const csatCalls = (d: Desk) => d.calls.filter((c) => JSON.stringify(c.body ?? {}).includes("nod_csat_"));
const events = (d: Desk, kind: string) => d.ctx.log.list().filter((e) => e.kind === kind);

describe("schedule", () => {
  test("closing a request schedules one question csat.delay_min later; nothing is sent before it is due", async () => {
    const d = deskCtx();
    const id = await closed(d);
    const s = d.ctx.csat.get(id)!;
    expect(Date.parse(s.due_at) - d.clock.t).toBe(delayMs(d));
    expect(events(d, "csat.scheduled")).toHaveLength(1);
    d.clock.t += delayMs(d) - 1;
    expect(await tickCsat(d.ctx)).toEqual([]);
    expect(csatCalls(d)).toHaveLength(0);
  });

  test("a request that is not closed is not asked; scheduling twice keeps the first", async () => {
    const d = deskCtx();
    const id = await closed(d);
    const esc = d.ctx.store.get(id)!;
    expect(scheduleCsat(d.ctx, { ...esc, state: "sent" })).toBe(false);
    expect(scheduleCsat(d.ctx, esc)).toBe(false);
    expect(events(d, "csat.scheduled")).toHaveLength(1);
  });

  test("judge mode's fast clock shortens the delay like the ladder's", async () => {
    const d = deskCtx();
    const id = await closed(d);
    d.ctx.db.prepare("DELETE FROM csat_surveys").run();
    const esc = { ...d.ctx.store.get(id)!, fast_clock: true };
    scheduleCsat(d.ctx, esc);
    expect(Date.parse(d.ctx.csat.get(id)!.due_at) - d.clock.t).toBe(d.ctx.nod.csat.delay_min * d.ctx.nod.fast_clock.real_ms_per_minute);
  });
});

describe("send", () => {
  test("due → nod_csat_<lang> to the guest with the request id, sent once even when two ticks race", async () => {
    const d = deskCtx();
    const id = await closed(d, "hi");
    d.clock.t += delayMs(d);
    const [a, b] = await Promise.all([tickCsat(d.ctx), tickCsat(d.ctx)]);
    expect([...a, ...b]).toEqual([id]);
    await tickCsat(d.ctx);
    const calls = csatCalls(d);
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(calls[0].body)).toContain(csatTemplate(d.ctx.nod, "hi"));
    expect(JSON.stringify(calls[0].body)).toContain(id);
    expect(d.ctx.csat.get(id)).toMatchObject({ send_status: "sent" });
    expect(events(d, "csat.sent")).toHaveLength(1);
  });

  test("a language without its own template gets the fallback's", () => {
    const d = deskCtx();
    const nod = { ...d.ctx.nod, csat: { ...d.ctx.nod.csat, template: "t_{lang}", template_langs: ["en", "hi"] } };
    expect(csatTemplate(nod, "hi")).toBe("t_hi");
    expect(csatTemplate(nod, "ms")).toBe(`t_${nod.kipps.template_lang_fallback}`);
    expect(csatTemplate(nod, undefined)).toBe(`t_${nod.kipps.template_lang_fallback}`);
  });

  test("restart: a fresh store on the same database sends what came due while the server was down, once", async () => {
    const d = deskCtx();
    const id = await closed(d);
    d.clock.t += delayMs(d) * 3;
    // The new process: a new CsatStore over the same SQLite file. The guest's number survives here only because the test keeps
    // the same in-memory map; without it the question is skipped (next test).
    d.ctx.csat = new CsatStore(d.ctx.db, d.ctx.log, d.ctx.now);
    expect(await tickCsat(d.ctx)).toEqual([id]);
    d.ctx.csat = new CsatStore(d.ctx.db, d.ctx.log, d.ctx.now);
    expect(await tickCsat(d.ctx)).toEqual([]);
    expect(csatCalls(d)).toHaveLength(1);
  });

  test("no number in memory → skipped, nothing sent; Kipps refusing → failed, not retried", async () => {
    const d = deskCtx();
    const id = await closed(d);
    d.ctx.phones.delete(id);
    d.clock.t += delayMs(d);
    await tickCsat(d.ctx);
    expect(d.ctx.csat.get(id)).toMatchObject({ send_status: "skipped", send_detail: "no_contact" });
    expect(csatCalls(d)).toHaveLength(0);

    const f = deskCtx({ reply: (c) => (JSON.stringify(c.body ?? {}).includes("nod_csat_") ? new Response("no", { status: 400 }) : Response.json({ ok: true })) });
    const fid = await closed(f);
    f.clock.t += delayMs(f);
    await tickCsat(f.ctx);
    await tickCsat(f.ctx);
    expect(f.ctx.csat.get(fid)).toMatchObject({ send_status: "failed" });
    expect(events(f, "csat.failed")).toHaveLength(1);
  });
});

describe("record_csat", () => {
  async function asked(d: Desk) {
    const id = await closed(d);
    d.clock.t += delayMs(d);
    await tickCsat(d.ctx);
    return id;
  }

  test("1–5 is saved, with csat.recorded and the thanks text; a later answer replaces the earlier", async () => {
    const d = deskCtx();
    const id = await asked(d);
    const r = await runFunction(d.ctx, "record_csat", { escalation_id: id, score: "4" });
    expect(r.body).toMatchObject({ ok: true, recorded: true, score: 4, message_hint: d.ctx.langs.en.csat.thanks });
    await runFunction(d.ctx, "record_csat", { escalation_id: id, score: 5 });
    expect(d.ctx.csat.get(id)!.score).toBe(5);
    expect(events(d, "csat.recorded").map((e) => e.data)).toEqual([
      { score: 4, replaced: false },
      { score: 5, replaced: true },
    ]);
  });

  test.each([0, 6, "4.5", "five", "", null, -1, 3.2])("score %j is refused with the ask-again text and nothing is saved", async (score) => {
    const d = deskCtx();
    const id = await asked(d);
    const r = await runFunction(d.ctx, "record_csat", { escalation_id: id, score, guest_lang: "ms" });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ error: "bad_score", message_hint: d.ctx.langs.ms.csat.ask_again });
    expect(d.ctx.csat.get(id)!.score).toBeNull();
  });

  test("a question that was never sent cannot be answered", async () => {
    const d = deskCtx();
    const id = await closed(d);
    expect((await runFunction(d.ctx, "record_csat", { escalation_id: id, score: 5 })).body).toMatchObject({ recorded: false, reason: "no_survey" });
    expect((await runFunction(d.ctx, "record_csat", { escalation_id: "esc_none", score: 5 })).body).toMatchObject({ recorded: false });
    expect((await runFunction(d.ctx, "record_csat", { score: 5 })).status).toBe(400);
  });

  test("the score goes on the guest's Kipps contact as the csat field", async () => {
    const d = deskCtx({ reply: (c) => (c.method === "GET" ? Response.json(c.url.includes("/c/fields/") ? [{ name: "csat" }] : []) : Response.json({ id: 7 })) });
    const id = await asked(d);
    d.ctx.nod = { ...d.ctx.nod, kipps: { ...d.ctx.nod.kipps, contacts: { ...CONTACTS, enabled: true } } };
    const r = await runFunction(d.ctx, "record_csat", { escalation_id: id, score: 3 });
    await r.later?.();
    await settle();
    const post = d.calls.find((c) => c.method === "POST" && c.url.includes("/c/contacts/"));
    expect(post?.body.custom_fields).toMatchObject({ csat: 3 });
    expect(JSON.stringify(d.ctx.log.list())).not.toContain(GUEST);
  });
});

describe("summary", () => {
  test("median of the answers; asked counts questions sent", async () => {
    expect([parseScore(" 5 "), parseScore(2), parseScore("2.0")]).toEqual([5, 2, null]);
    expect([median([]), median([3]), median([5, 1, 4]), median([1, 2, 4, 5])]).toEqual([null, 3, 4, 3]);
    const d = deskCtx();
    const id = await closed(d);
    d.clock.t += delayMs(d);
    await tickCsat(d.ctx);
    await runFunction(d.ctx, "record_csat", { escalation_id: id, score: 2 });
    expect(d.ctx.csat.summary()).toEqual({ asked: 1, answered: 1, median: 2 });
  });
});
