import { describe, expect, test } from "vitest";
import { adminAuthorized } from "@/src/kipps/auth";
import { runFunction } from "@/src/kipps/functions";
import { bestMatch, normalize } from "@/src/learn/match";
import { knownAnswers } from "@/src/learn/store";
import { answerQuestion } from "@/src/learn/teach";
import { deskCtx, GUEST } from "./kipps-fixture";

// Teach once (PRD §5.6): the store, the manager's answer step and the owner's revoke token. Stop words and the threshold are
// frozen here so an owner's edit of config/nod.json learn does not turn these red.

const LEARN = { jaccard_min: 0.5, stopwords: ["a", "the", "is", "can", "i", "my", "there", "in"] };

const openQuestion = async (ctx: ReturnType<typeof deskCtx>["ctx"], question_en = "Can I bring my dog?") => {
  const r = await runFunction(ctx, "request_action", {
    type: "unknown_question", booking_code: "NOD-0001", question_en, topic: "pets", ask_en: question_en, tried: "none",
    guest_text: question_en, phone: GUEST,
  });
  expect(r.body.result).toBe("sent_to_manager");
  return String(r.body.escalation_id);
};

describe("match", () => {
  test("normalize keeps words, drops stop words and order", () => {
    expect(normalize("Can I bring my DOG, bring?", LEARN.stopwords)).toBe("bring dog");
    expect(normalize("dog bring", LEARN.stopwords)).toBe(normalize("Can I bring my dog?", LEARN.stopwords));
  });

  test("a learned answer matches on words only, never on a broad topic", () => {
    const known = [{ topic: undefined, question_en: "Can I bring my dog?", answer_en: "Yes", source: "learned" as const }];
    expect(bestMatch("Is there a pool?", "pets", known, LEARN)).toBeNull();
    expect(bestMatch("Can I bring a dog along?", undefined, known, LEARN)?.source).toBe("learned");
  });
});

describe("LearnStore", () => {
  test("teach, list, revoke once; the same question replaces the older answer", () => {
    const { ctx } = deskCtx();
    const a = ctx.learn.teach({ question_en: "Can I bring my dog?", answer_en: "Small dogs only.", topic: "Pets", by: "duty" });
    expect(a).toMatchObject({ topic: "pets", revoked_at: null, taught_by: "duty" });
    const b = ctx.learn.teach({ question_en: "my dog, can I bring?", answer_en: "No pets.", by: "owner" });
    expect(ctx.learn.active().map((x) => x.id)).toEqual([b.id]);
    expect(ctx.learn.get(a.id)?.revoked_by).toBe("replaced:owner");
    expect(ctx.learn.revoke(b.id, "admin")).toBe(true);
    expect(ctx.learn.revoke(b.id, "admin")).toBe(false);
    expect(ctx.learn.revoke("learn_nothing", "admin")).toBe(false);
    expect(ctx.learn.list()).toHaveLength(2);
    expect(ctx.learn.active()).toEqual([]);
    expect(ctx.log.list().filter((e) => e.kind.startsWith("learn.")).map((e) => e.kind)).toEqual(["learn.saved", "learn.revoked", "learn.saved", "learn.revoked"]);
    expect(() => ctx.learn.teach({ question_en: " ", answer_en: "x", by: "duty" })).toThrow();
  });

  test("the FAQ comes first; learned answers follow it", () => {
    const { ctx } = deskCtx();
    ctx.learn.teach({ question_en: "Is there a gym?", answer_en: "No gym.", by: "duty" });
    const known = knownAnswers(ctx.policy.property.faq, ctx.learn);
    expect(known.map((k) => k.source)).toEqual([...ctx.policy.property.faq.map(() => "faq"), "learned"]);
  });
});

describe("answerQuestion", () => {
  test("decides and closes the question, saves the answer, sends the notice; check_status gives the answer with the local introduction (D44)", async () => {
    const { ctx, calls } = deskCtx();
    const id = await openQuestion(ctx);
    const before = calls.length;
    const a = answerQuestion(ctx, id, { answer_en: "Small dogs\nare welcome.", by: "duty" });
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    await a.later();
    expect(ctx.store.get(id)).toMatchObject({ state: "closed", outcome: "approved", choice: "answered", decided_by: "duty" });
    expect(a.learned).toMatchObject({ escalation_id: id, answer_en: "Small dogs are welcome." });
    const sent = calls.slice(before);
    expect(sent).toHaveLength(1);
    expect(sent[0].body.to).toBe(GUEST);
    expect(sent[0].body.parameters.body).toEqual([id]);
    // The answer is kept on the request (saved for others or not), so check_status can read it to the guest.
    const st = await runFunction(ctx, "check_status", { escalation_id: id });
    expect(st.body).toMatchObject({ reply: `${ctx.langs.en.update.learned_intro} Small dogs are welcome.\n${ctx.langs.en.csat.ask_in_chat}` });
    expect((await runFunction(ctx, "answer_lookup", { question_en: "Can I bring a dog along?" })).body).toMatchObject({ found: true, source: "learned" });
  });

  test("not saved → nothing learned; refused when missing, not a question, empty, or already decided", async () => {
    const { ctx } = deskCtx();
    const id = await openQuestion(ctx, "Can I use the kitchen?");
    expect(answerQuestion(ctx, id, { answer_en: "  ", by: "duty" })).toEqual({ ok: false, error: "empty_answer" });
    const a = answerQuestion(ctx, id, { answer_en: "Today only.", by: "duty", save: false });
    expect(a.ok && a.learned).toBe(null);
    expect(ctx.learn.list()).toEqual([]);
    expect(answerQuestion(ctx, id, { answer_en: "Again", by: "duty" })).toEqual({ ok: false, error: "not_decidable" });
    expect(answerQuestion(ctx, "esc_nothing", { answer_en: "x", by: "duty" })).toEqual({ ok: false, error: "not_found" });
    const late = await runFunction(ctx, "request_action", {
      type: "late_checkout", booking_code: "NOD-0001", until_time: "14:00", ask_en: "Stay until 14:00", tried: "none", guest_text: "late?",
    });
    expect(answerQuestion(ctx, String(late.body.escalation_id), { answer_en: "x", by: "duty" })).toEqual({ ok: false, error: "not_a_question" });
  });
});

describe("adminAuthorized", () => {
  const token = "admin-token-for-tests-only-abcdefghij";
  const env = { NOD_ADMIN_TOKEN: token } as unknown as NodeJS.ProcessEnv;
  test("only Bearer with the exact token, and only when a long enough token is set", () => {
    expect(adminAuthorized(`Bearer ${token}`, env)).toBe(true);
    expect(adminAuthorized(`bearer   ${token}`, env)).toBe(true);
    expect(adminAuthorized(`Bearer ${token}x`, env)).toBe(false);
    expect(adminAuthorized(token, env)).toBe(false);
    expect(adminAuthorized(null, env)).toBe(false);
    expect(adminAuthorized(`Bearer ${token}`, {} as NodeJS.ProcessEnv)).toBe(false);
    expect(adminAuthorized("Bearer short", { NOD_ADMIN_TOKEN: "short" } as unknown as NodeJS.ProcessEnv)).toBe(false);
  });
});
