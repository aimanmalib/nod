import { createHash, randomInt } from "node:crypto";
import { PmsError, type Booking } from "@/src/pms/port";
import type { Ctx } from "../desk";

// A judge's sandbox stay (D-N13), kept per WhatsApp sender. judge_mode makes one on purpose; request_action makes one when the
// agent skipped judge_mode and a request arrives with the sender's number but no booking code (config/nod.json judge.by_phone,
// D49: the live run of 18 December had judge mode answered from the instructions with no call, so every request stopped at
// «booking code?»). The sender is kept as a salted sha256 in memory only (D-N11), so a restart forgets it and the next request
// simply gets a new stay.

const stays = new WeakMap<object, Map<string, string>>();

const key = (ctx: Ctx, phone: string) => createHash("sha256").update(`${ctx.secret}:${phone.replace(/\D/g, "")}`).digest("hex");

function bySender(ctx: Ctx) {
  let m = stays.get(ctx.store);
  if (!m) stays.set(ctx.store, (m = new Map()));
  return m;
}

/** A new sandbox booking in the judge room, with the seeded fault reported. Linked to the sender when a number is given. */
export function newJudgeStay(ctx: Ctx, name: string, lang: string, phone = ""): Booking {
  const j = ctx.nod.judge;
  let code = "";
  for (let tries = 0; tries < 20 && !code; tries++) {
    const candidate = `${j.code_prefix}${String(randomInt(0, 10_000)).padStart(4, "0")}`;
    if (!ctx.pms.booking(candidate)) code = candidate;
  }
  if (!code) throw new PmsError("exists", "no free judge booking code");
  const b = ctx.pms.addBooking({ code, guest_name: name || j.last_name, last_name: j.last_name, lang, room: j.room, nights: j.nights });
  ctx.pms.reportIssue(j.room, j.seeded_issue);
  if (phone.replace(/\D/g, "")) bySender(ctx).set(key(ctx, phone), b.code);
  return b;
}

/** The sender's sandbox stay: the one already linked while it is still booked, else a new one (`started` true). */
export function judgeStayFor(ctx: Ctx, phone: string, lang: string): { booking: Booking; started: boolean } {
  const b = knownJudgeStay(ctx, phone);
  if (b) return { booking: b, started: false };
  const booking = newJudgeStay(ctx, "", lang, phone);
  ctx.log.append({ kind: "desk.judge_by_phone", booking_code: booking.code, data: { room: booking.room } });
  return { booking, started: true };
}

/** The sender's sandbox stay when one is linked and still booked; never makes one (the monitor, src/watch). */
export function knownJudgeStay(ctx: Ctx, phone: string): Booking | undefined {
  const known = bySender(ctx).get(key(ctx, phone));
  const b = known ? ctx.pms.booking(known) : undefined;
  return b && b.status === "booked" ? b : undefined;
}

/** Link a stay judge_mode already made (no number reached it) to the sender; false when the code is not a booked judge stay. */
export function linkJudgeStay(ctx: Ctx, phone: string, code: string): boolean {
  const b = ctx.pms.booking(code);
  if (!b || b.status !== "booked" || !code.startsWith(ctx.nod.judge.code_prefix) || !phone.replace(/\D/g, "")) return false;
  bySender(ctx).set(key(ctx, phone), b.code);
  return true;
}

/** The booking a call is about. A judge stay code that is not the sender's current stay is an old one the agent carried over from
 *  earlier in the chat (live try 11, 21 December: a towel request came with the 19 December stay and was answered with that stay's
 *  old decision, D101), so the sender's current stay replaces it. Any other code, or no linked stay, is kept as passed. */
export function currentStayCode(ctx: Ctx, code: string, phone: string): string {
  if (!code || !phone || !code.startsWith(ctx.nod.judge.code_prefix)) return code;
  const now = knownJudgeStay(ctx, phone);
  if (!now || now.code === code) return code;
  ctx.log.append({ kind: "desk.judge_stay_replaced", booking_code: now.code, data: { passed: code } });
  return now.code;
}
