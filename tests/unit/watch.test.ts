import { describe, expect, test } from "vitest";
import { runFunction } from "@/src/kipps/functions";
import type { ChatLine } from "@/src/live/conversation";
import { misses } from "@/src/watch/rules";
import { tickWatch } from "@/src/watch/runner";
import { GUEST, phone, PRIMARY } from "./kipps-fixture";
import { NOW } from "./pms-fixture";
import { agent, call, type Conv, guest, kippsAt, page, reads, WATCH, watchDesk } from "./watch-fixture";

// The server-side fallback for a missed function call (J20, D51). Live run of 18 December: four guest messages got an
// error-style reply with no function call («trouble sending, try again») and one reply promised the duty manager with no call.
// Config and helpers: ./watch-fixture.ts.

describe("which guest messages the agent missed", () => {
  const chat = (lines: ChatLine[]) => [{ phone: GUEST, lines }];

  test("error reply, promise without a call, and no reply are flagged", () => {
    const lines = [
      guest(900, "Please move me, the AC is broken"),
      agent(890, "I'm having trouble sending that, please try again"),
      guest(600, "Can a person help me?"),
      agent(590, "I will ask the duty manager for you"),
      guest(300, "Hello?"),
    ];
    expect(misses(chat(lines), [], NOW, WATCH).map((m) => [m.text, m.why])).toEqual([
      ["Please move me, the AC is broken", "error_reply"],
      ["Can a person help me?", "promise_reply"],
      ["Hello?", "no_reply"],
    ]);
  });

  test("a call in the window, or a plain answer, is not flagged", () => {
    const lines = [guest(900, "Late checkout at 2 pm?"), agent(880, "Your manager will reply soon"), guest(600, "Wifi password?"), agent(590, "It is on the card")];
    expect(misses(chat(lines), [call(885, "request_action")], NOW, WATCH)).toEqual([]);
  });

  test("the window ends at the next guest message: a later call does not cover an earlier miss", () => {
    const lines = [guest(900, "Refund please"), agent(890, "Trouble processing"), guest(600, "Refund 2500"), agent(590, "Sent to the manager")];
    expect(misses(chat(lines), [call(595, "request_action")], NOW, WATCH).map((m) => m.text)).toEqual(["Refund please"]);
  });

  test("too young (settle_s) or too old (max_age_min) is not judged", () => {
    const lines = [guest(31 * 60, "old"), guest(30, "new")];
    expect(misses(chat(lines), [], NOW, WATCH)).toEqual([]);
  });
});

const missed = (who: string): Conv => ({
  phone_number: who.replace("+", ""),
  messages: [
    { role: "user", content: "AC kharab hai, room badal do", created_at: kippsAt(600) },
    { role: "assistant", content: "I'm having trouble processing that, please try again", created_at: kippsAt(590) },
  ],
});

describe("the monitor's pass", () => {
  test("off = no read and nothing opened", async () => {
    const { ctx, calls } = watchDesk([page([missed(GUEST)])], { enabled: false });
    expect(await tickWatch(ctx)).toEqual([]);
    expect(reads(calls)).toHaveLength(0);
  });

  test("a missed message opens one human_request, once, without touching the function call log", async () => {
    const { ctx, calls, w } = watchDesk([page([missed(GUEST)]), page([missed(GUEST)])]);
    const first = await tickWatch(ctx);
    expect(first).toHaveLength(1);
    expect(first[0].why).toBe("error_reply");
    const esc = ctx.store.get(String(first[0].escalation_id));
    expect(esc).toMatchObject({ type: "human_request", guest_text: "AC kharab hai, room badal do" });
    expect(esc?.ask_en).toBe("Guest wrote: AC kharab hai, room badal do");
    expect(esc?.tried).toBe("error reply; monitor");
    expect(await tickWatch(ctx)).toEqual([]);
    expect(reads(calls)).toHaveLength(2);
    const logged = w.db.prepare("SELECT count(*) AS n FROM function_calls").get() as { n: number };
    expect(logged.n).toBe(0);
    const kinds = ctx.log.list({ limit: 500 }).map((e) => e.kind);
    expect(kinds.filter((k) => k === "watch.missed")).toHaveLength(1);
  });

  test("a known judge sender's request lands on their sandbox stay", async () => {
    const { ctx } = watchDesk([page([missed(GUEST)])]);
    const code = String((await runFunction(ctx, "judge_mode", { lang: "en", phone: GUEST })).body.booking_code);
    ctx.db.prepare("DELETE FROM function_calls").run();
    const [r] = await tickWatch(ctx);
    expect(ctx.store.get(String(r.escalation_id))?.booking_code).toBe(code);
  });

  test("a manager's own chat is never judged", async () => {
    const { ctx } = watchDesk([page([missed(PRIMARY.phone), missed(phone("43"))])]);
    const out = await tickWatch(ctx);
    expect(out).toHaveLength(1);
  });

  test("a failed read logs and opens nothing", async () => {
    const { ctx } = watchDesk([{}], { status: 500 });
    expect(await tickWatch(ctx)).toEqual([]);
    expect(ctx.log.list({ limit: 500 }).some((e) => e.kind === "watch.read_failed")).toBe(true);
  });
});
