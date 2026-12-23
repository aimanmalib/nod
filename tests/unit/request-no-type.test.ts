import { describe, expect, test } from "vitest";
import { runFunction } from "@/src/kipps/functions";
import { deskCtx, GUEST } from "./kipps-fixture";

// request_action without a request type the server knows (D152). On 22 December a guest's photo arrived that way and Kipps got
// HTTP 400, so the guest got nothing useful. The answer is now one question in the guest's language, and nothing is opened.

type Desk = ReturnType<typeof deskCtx>;
const call = (d: Desk, input: unknown, fn = "request_action") => runFunction(d.ctx, fn, input);
const count = (d: Desk, table: string) => (d.ctx.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const photo = { ask_en: "Photo of a leaking air conditioner", guest_text: "", tried: "none", phone: GUEST };

describe("a request without a known type", () => {
  for (const lang of ["en", "hi", "ta", "ms"])
    test(`${lang}: HTTP 200 and one question in the guest's language, no type or an unknown one`, async () => {
      const d = deskCtx();
      const want = d.ctx.langs[lang].hint.ask_what;
      expect(want.match(/[?？]/g)).toHaveLength(1);
      for (const type of [undefined, "", null, 7, "photo", "Leaking AC"]) {
        const r = await call(d, { ...photo, type, guest_lang: lang });
        expect(r.status, String(type)).toBe(200);
        expect(r.body).toMatchObject({ ok: true, result: "needs_info", status: "needs_info", missing: ["type"], reply: want, message_hint: want });
        expect(r.later).toBeUndefined();
      }
      expect((await call(d, { ...photo, lang })).body.reply).toBe(want);
    });

  test("Hinglish and an unknown language get the fallback file; without a language the booking's is used", async () => {
    const d = deskCtx();
    const fallback = d.ctx.langs[d.ctx.nod.kipps.template_lang_fallback].hint.ask_what;
    for (const guest_lang of ["hi-Latn", "xx"]) expect((await call(d, { ...photo, guest_lang })).body.reply).toBe(fallback);
    const booking = ["NOD-0001", "NOD-0002", "NOD-0003"].map((c) => d.ctx.pms.booking(c)!).find((b) => d.ctx.langs[b.lang] && b.lang !== d.ctx.nod.kipps.template_lang_fallback)!;
    expect((await call(d, { ...photo, booking_code: booking.code.toLowerCase() })).body.reply).toBe(d.ctx.langs[booking.lang].hint.ask_what);
  });

  test("nothing is opened: no request, no judge stay, no call to Kipps", async () => {
    const d = deskCtx();
    const before = [count(d, "escalations"), count(d, "bookings")];
    const r = await call(d, { ...photo, guest_lang: "en" });
    expect(r.body).not.toHaveProperty("judge_stay");
    expect([count(d, "escalations"), count(d, "bookings")]).toEqual(before);
    expect(d.ctx.log.list().filter((e) => e.kind === "desk.judge_by_phone")).toEqual([]);
    expect(d.calls).toHaveLength(0);
  });

  test("a decision the guest has not heard yet still waits for their next real request", async () => {
    const d = deskCtx();
    const late = { type: "late_checkout", until_time: "14:00", booking_code: "NOD-0001", phone: GUEST, guest_lang: "en", tried: "none", ask_en: "Stay until 14:00" };
    const id = String((await call(d, late)).body.escalation_id);
    d.ctx.store.decide(id, { outcome: "taken_over", by: "duty" });
    d.ctx.store.move(id, "closed");
    expect((await call(d, { ...photo, booking_code: "NOD-0001" })).body).not.toHaveProperty("answered_request");
    expect((await call(d, late)).body.answered_request).toBe(id);
  });

  test("the call counts against the hourly limits like any other, and is refused above them", async () => {
    const d = deskCtx();
    const { functions_per_hour, request_action_per_booking_per_hour } = d.ctx.policy.rateLimits;
    const now = d.ctx.now().getTime();
    await call(d, { ...photo, booking_code: "NOD-0001" });
    expect(d.ctx.rate.load("NOD-0001", now)).toEqual({ booking_last_hour: 1, functions_last_hour: 1 });
    for (let i = 0; i < request_action_per_booking_per_hour; i++) d.ctx.rate.hit("NOD-0001", now);
    expect((await call(d, { ...photo, booking_code: "NOD-0001" })).body).toMatchObject({ result: "busy", scope: "booking" });
    for (let i = 0; i < functions_per_hour; i++) d.ctx.rate.hit(undefined, now);
    expect(await call(d, photo)).toMatchObject({ status: 429, body: { result: "busy", scope: "global" } });
  });

  test("the log keeps the word that was passed only when it looks like one, never the guest's text or number", async () => {
    const d = deskCtx();
    await call(d, { ...photo, type: "photo_report" });
    await call(d, { ...photo, type: `please call ${GUEST}` });
    const said = d.ctx.log.list().filter((e) => e.kind === "desk.no_type").map((e) => e.data.passed);
    expect(said).toEqual(["photo_report", "?"]);
    expect(JSON.stringify(d.ctx.log.list())).not.toContain(GUEST.slice(-6));
  });
});

test("a body that is not an object and an unknown function name stay errors; a known type is untouched", async () => {
  const d = deskCtx();
  expect((await call(d, "not json")).status).toBe(400);
  expect((await call(d, photo, "no_such_function")).status).toBe(404);
  expect((await call(d, { type: "late_checkout", booking_code: "NOD-0001" })).body).toMatchObject({ result: "needs_info", missing: ["until_time"] });
});
