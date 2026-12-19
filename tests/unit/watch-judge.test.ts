import { describe, expect, test } from "vitest";
import { runFunction } from "@/src/kipps/functions";
import { recordCall } from "@/src/live/calls";
import type { ChatLine } from "@/src/live/conversation";
import { judgeLinks, misses } from "@/src/watch/rules";
import { tickWatch } from "@/src/watch/runner";
import { GUEST } from "./kipps-fixture";
import { NOW } from "./pms-fixture";
import { agent, ago, call, type Conv, guest, kippsAt, page, WATCH, watchDesk } from "./watch-fixture";

// D61: the three gaps the live run of 18 December left. (1) The agent asked leave instead of acting («would you like me to
// request…», lr-06). (2) «judge mode» was answered from the instructions with no judge_mode call. (3) With no sender number,
// every request stopped at needs_info «booking code?», so 0 of 5 escalations reached a manager.

const chat = (lines: ChatLine[]) => [{ phone: GUEST, lines }];
const ON = { byPhone: true };
const stuck = (s: number) => call(s, "request_action", { result: "needs_info", sender: "none", sender_from: "none" });

describe("offer_reply: asking leave instead of acting", () => {
  test("an offer with no call is flagged, in English, Hinglish and Malay", () => {
    const lines = [
      guest(900, "AC is not cooling"),
      agent(890, "Would you like me to request the manager to move you?"),
      guest(600, "AC thanda nahi kar raha"),
      agent(590, "Kya main aapke liye request bhej doon?"),
      guest(300, "Penghawa dingin rosak"),
      agent(290, "Adakah anda mahu saya hantar permintaan?"),
    ];
    expect(misses(chat(lines), [], NOW, WATCH).map((m) => m.why)).toEqual(["offer_reply", "offer_reply", "offer_reply"]);
  });

  test("a plain answer is still not flagged, and an empty list turns the check off", () => {
    const lines = [guest(900, "Wifi password?"), agent(890, "It is on the card in your room"), guest(600, "Late checkout?"), agent(590, "Would you like me to check?")];
    expect(misses(chat(lines), [], NOW, WATCH, ON).map((m) => m.text)).toEqual(["Late checkout?"]);
    expect(misses(chat(lines), [], NOW, { ...WATCH, offer_reply: [] }, ON)).toEqual([]);
  });
});

describe("needs_info_no_number: stuck at «booking code?» with no number", () => {
  const lines = [guest(600, "Please move me, the AC is broken"), agent(590, "Please share your booking code")];

  test("flagged only with judge.by_phone and stuck_needs_info", () => {
    expect(misses(chat(lines), [stuck(595)], NOW, WATCH, ON).map((m) => m.why)).toEqual(["needs_info_no_number"]);
    expect(misses(chat(lines), [stuck(595)], NOW, WATCH, { byPhone: false })).toEqual([]);
    expect(misses(chat(lines), [stuck(595)], NOW, { ...WATCH, stuck_needs_info: false }, ON)).toEqual([]);
  });

  test("a number from a header (D53), another result, or another call in the window is not flagged", () => {
    const header = call(595, "request_action", { result: "needs_info", sender: "other", sender_from: "header:x-phone" });
    expect(misses(chat(lines), [header], NOW, WATCH, ON)).toEqual([]);
    expect(misses(chat(lines), [call(595, "request_action", { result: "sent_to_manager", sender: "none", sender_from: "none" })], NOW, WATCH, ON)).toEqual([]);
    expect(misses(chat(lines), [stuck(595), call(594, "answer_lookup")], NOW, WATCH, ON)).toEqual([]);
  });

  test("one flag per guest message, however many needs_info calls", () => {
    expect(misses(chat(lines), [stuck(595), stuck(592)], NOW, WATCH, ON)).toHaveLength(1);
  });
});

describe("judgeLinks: «judge mode» with no numbered judge_mode call", () => {
  const lines = [guest(600, "JUDGE MODE"), agent(590, "Judge mode is on!")];

  test("no call = link a new stay; a judge_mode with no number = link its stay; with a number = nothing", () => {
    expect(judgeLinks(chat(lines), [], NOW, WATCH, ON)).toEqual([{ phone: GUEST, at: ago(600), code: null }]);
    const bare = call(595, "judge_mode", { sender: "none", sender_from: "none", booking_code: "NOD-J0007" });
    expect(judgeLinks(chat(lines), [bare], NOW, WATCH, ON)[0].code).toBe("NOD-J0007");
    expect(judgeLinks(chat(lines), [call(595, "judge_mode")], NOW, WATCH, ON)).toEqual([]);
  });

  test("off without judge.by_phone, and other lines are never links", () => {
    expect(judgeLinks(chat(lines), [], NOW, WATCH, { byPhone: false })).toEqual([]);
    expect(judgeLinks(chat([guest(600, "AC broken")]), [], NOW, WATCH, ON)).toEqual([]);
  });
});

const judgeChat = (): Conv => ({
  phone_number: GUEST.replace("+", ""),
  messages: [
    { role: "user", content: "judge mode", created_at: kippsAt(900) },
    { role: "assistant", content: "Judge mode is on, room 204.", created_at: kippsAt(890) },
    { role: "user", content: "AC kharab hai, room badal do", created_at: kippsAt(600) },
    { role: "assistant", content: "Please share your booking code", created_at: kippsAt(590) },
  ],
});
const noNumber = (ctx: Parameters<typeof tickWatch>[0], s: number) =>
  recordCall(ctx.db, new Date(ago(s)), "request_action", 200, { result: "needs_info" }, { type: "room_move" }, "none", { from: "none", keys: [] });
const kinds = (ctx: Parameters<typeof tickWatch>[0]) => ctx.log.list({ limit: 500 }).map((e) => e.kind);

describe("the monitor's pass with judge mode by phone", () => {
  test("links a judge stay to the chat and opens the stuck request on it, sending nothing to the guest", async () => {
    const { ctx, calls } = watchDesk([page([judgeChat()]), page([judgeChat()])]);
    noNumber(ctx, 595);
    const [r, ...rest] = await tickWatch(ctx);
    expect(rest).toEqual([]);
    expect(r.why).toBe("needs_info_no_number");
    const esc = ctx.store.get(String(r.escalation_id));
    expect(esc).toMatchObject({ type: "human_request", guest_text: "AC kharab hai, room badal do" });
    expect(String(esc?.booking_code)).toMatch(new RegExp(`^${ctx.nod.judge.code_prefix}`));
    expect(kinds(ctx).filter((k) => k === "watch.judge_linked")).toHaveLength(1);
    const digits = GUEST.replace(/\D/g, "");
    expect(calls.filter((c) => c.method !== "GET" && JSON.stringify(c).includes(digits))).toEqual([]);
    expect(await tickWatch(ctx)).toEqual([]);
    expect(kinds(ctx).filter((k) => k === "watch.judge_linked")).toHaveLength(1);
  });

  test("judge_mode ran with no number: its own stay is linked, not a new one", async () => {
    const { ctx, clock } = watchDesk([page([judgeChat()])]);
    clock.t = Date.parse(ago(895));
    const code = String((await runFunction(ctx, "judge_mode", { lang: "en" })).body.booking_code);
    clock.t = NOW.getTime();
    noNumber(ctx, 595);
    const [r] = await tickWatch(ctx);
    expect(ctx.store.get(String(r.escalation_id))?.booking_code).toBe(code);
  });

  test("judge.by_phone off, or a chat with no judge stay: nothing linked, nothing opened", async () => {
    const off = watchDesk([page([judgeChat()])], { byPhone: false }).ctx;
    noNumber(off, 595);
    expect(await tickWatch(off)).toEqual([]);
    expect(kinds(off)).not.toContain("watch.judge_linked");
    const plain: Conv = { ...judgeChat(), messages: judgeChat().messages.slice(2) };
    const real = watchDesk([page([plain])]).ctx;
    noNumber(real, 595);
    expect(await tickWatch(real)).toEqual([]);
  });
});
