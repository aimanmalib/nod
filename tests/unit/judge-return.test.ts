import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { decideByLink, optionsFor } from "@/src/escalation/decide";
import { readBrief } from "@/src/escalation/brief";
import { signLink } from "@/src/escalation/links";
import { runFunction } from "@/src/kipps/functions";
import { deskCtx, ENV, GUEST } from "./kipps-fixture";

// The way back from the decision page to the guest's chat (F6, D116): only a judge-mode request carries a code for it, and
// asking check_status about that code answers with the request that was just decided.

type Desk = ReturnType<typeof deskCtx>;
const refund = { type: "refund", amount: "2500", currency: "INR", reason: "tour cancelled" };

async function open(d: Desk, booking_code: string, body: Record<string, unknown>) {
  const r = await runFunction(d.ctx, "request_action", { booking_code, ask_en: "please decide", tried: "the rules", phone: GUEST, ...body });
  expect(r.body.result).toBe("sent_to_manager");
  return String(r.body.escalation_id);
}
const link = (d: Desk, id: string) =>
  signLink({ escalation_id: id, manager_id: "chat" }, { secret: ENV.NOD_LINK_SECRET!, ttlMin: 120, now: d.ctx.now() }).token;
const decline = (d: Desk, id: string) =>
  expect(decideByLink(d.ctx, link(d, id), { outcome: "declined", reason: optionsFor(d.ctx, d.ctx.store.get(id)!).reasons[0] }).ok).toBe(true);
function chatCode(d: Desk, id: string) {
  const r = readBrief(d.ctx, link(d, id), "en");
  if (!r.ok) throw new Error(r.reason);
  return r.brief.chat_code;
}
/** check_status, called with the code the way agent rule 5 says to. */
const ask = async (d: Desk, code: string) =>
  (await runFunction(d.ctx, "check_status", code.startsWith("esc_") ? { escalation_id: code } : { booking_code: code })).body;

test("a judge's request carries the stay's code, and its status is the decision", async () => {
  const d = deskCtx();
  const stay = String((await runFunction(d.ctx, "judge_mode", { lang: "en" })).body.booking_code);
  const id = await open(d, stay, refund);
  decline(d, id);
  expect(chatCode(d, id)).toBe(stay);
  expect(await ask(d, stay)).toMatchObject({ escalation_id: id, outcome: "declined" });
});

test("two requests in one stay: the older one is asked about by its own id", async () => {
  const d = deskCtx();
  const stay = String((await runFunction(d.ctx, "judge_mode", { lang: "en" })).body.booking_code);
  const first = await open(d, stay, refund);
  const second = await open(d, stay, { type: "room_move", reason: "ac", desired_room_type: "deluxe" });
  decline(d, first);
  const code = chatCode(d, first)!;
  expect(await ask(d, code)).toMatchObject({ escalation_id: first, outcome: "declined" });
  expect(chatCode(d, second)).toBe(stay);
});

test("a guest's own request carries no code", async () => {
  const d = deskCtx();
  const id = await open(d, "NOD-0001", refund);
  decline(d, id);
  expect(chatCode(d, id)).toBeNull();
});

test("the typed-in question is the one the agent's instructions name, in every page language", () => {
  const typed = ["en", "ms"].map((l) => JSON.parse(readFileSync(`messages/${l}.json`, "utf8")).decide.statusText);
  expect(readFileSync("kipps/agent.md", "utf8")).toContain("«status <code>»");
  expect(typed).toEqual(typed.map(() => "status {code}"));
});
