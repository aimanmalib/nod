import type { Ctx } from "@/src/kipps/desk";
import { judgeStayFor, knownJudgeStay, linkJudgeStay } from "@/src/kipps/functions/judge-stay";
import type { FunctionCall } from "@/src/live/calls";
import { judgeLinks, type Chat } from "./rules";

// The monitor's half of judge mode by phone (D61). Live run of 18 December: «judge mode» was answered from the instructions with
// no judge_mode call, and no request carried the sender's number, so every request stopped at «booking code?». The monitor is the
// one part of Nod that sees each chat's number (the Kipps conversation list), so when a chat asked for judge mode and no
// judge_mode call carried a number, it links a sandbox stay to that chat: the one judge_mode made when its booking code is in the
// call log, else a new one. Nothing is sent to the guest; only judge.by_phone turns this on. Matching is by time: two judge chats
// in the same window can be linked the wrong way round (docs/LIMITS.md).

/** Link a judge stay to every chat that asked for judge mode without a numbered judge_mode call. Returns how many it linked. */
export function linkJudges(ctx: Ctx, chats: Chat[], calls: FunctionCall[]): number {
  const byPhone = ctx.nod.judge.by_phone;
  let n = 0;
  for (const l of judgeLinks(chats, calls, ctx.now(), ctx.nod.watch, { byPhone })) {
    if (knownJudgeStay(ctx, l.phone)) continue;
    const reused = l.code !== null && linkJudgeStay(ctx, l.phone, l.code);
    const code = reused ? l.code : judgeStayFor(ctx, l.phone, ctx.nod.kipps.template_lang_fallback).booking.code;
    ctx.log.append({ kind: "watch.judge_linked", booking_code: code, data: { stay: reused ? "judge_mode" : "new" } });
    n++;
  }
  return n;
}
