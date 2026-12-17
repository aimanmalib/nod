import { describe, expect, test } from "vitest";
import { ConfigError, parseConfig, rawConfig, settings } from "@/src/config/load";
import { buildCard, needLabel, type CardInput } from "@/src/escalation/card";
import { verifyLink } from "@/src/escalation/links";
import { runFunction } from "@/src/kipps/functions";
import { guestTemplate } from "@/src/kipps/texts";
import { csatTemplate } from "@/src/csat/runner";
import { deskCtx, ENV, GUEST, PRIMARY } from "./kipps-fixture";

// KJ11 / JG3: Meta is sent two manager cards; whichever is approved first is chosen by config/nod.json card.template. The short
// card has at most five body slots and carries the decision link as its URL button. Guest templates exist in English and
// Hindi only (the Kipps form offers those two); every other guest language falls back to English.

type Obj = Record<string, any>;
const nod = settings.nod;
const shortCfg = { ...nod.card, template: nod.card.short.template };

const input = (over: Partial<CardInput> = {}): CardInput => ({
  need: needLabel("P1", "room_move"),
  guest: "Alpha (NOD-0001)",
  room: "101",
  ask: "The AC is broken; move me to another room",
  tried: "No clean standard room is free tonight",
  policy: "Same-type moves are automatic; an upgrade needs the manager.",
  suggested: "a move to a better room at the same price",
  link: "https://example.test/d/abc.def",
  ...over,
});

describe("short manager card (KJ11)", () => {
  test("at most five body slots, the link token as the URL button, no link in the body", () => {
    const c = buildCard(input(), shortCfg);
    if (!c.ok) throw new Error("short card should build");
    expect(c.template).toBe(nod.card.short.template);
    expect(c.params.length).toBeLessThanOrEqual(5);
    expect(c.params).toHaveLength(nod.card.short.slots.length);
    expect(c.button).toBe("abc.def");
    expect(c.body).not.toContain("example.test");
    expect(c.words).toBeLessThanOrEqual(nod.card.max_words);
  });

  test("a slot the short card does not use may be empty; the link may not", () => {
    const unused = (["guest", "tried"] as const).filter((k) => !nod.card.short.slots.includes(k));
    expect(buildCard(input(Object.fromEntries(unused.map((k) => [k, ""]))), shortCfg).ok).toBe(true);
    expect(buildCard(input({ link: "" }), shortCfg)).toEqual({ ok: false, missing: ["link"] });
  });

  test("the full card stays the eight-slot card with no button", () => {
    const c = buildCard(input(), { ...nod.card, template: nod.card.full_template });
    if (!c.ok) throw new Error("card should build");
    expect(c.params).toHaveLength(8);
    expect(c.button).toBeUndefined();
  });

  test("with card.template = the short card, request_action sends five slots and the token in the URL button component", async () => {
    const { ctx, calls } = deskCtx({ nod: (n) => ({ ...n, card: { ...n.card, template: n.card.short.template } }) });
    const r = await runFunction(ctx, "request_action", {
      type: "late_checkout",
      booking_code: "NOD-0001",
      until_time: "14:00",
      ask_en: "Can I stay until 14:00 tomorrow?",
      phone: GUEST,
    });
    await r.later!();
    expect(calls).toHaveLength(1);
    const body = calls[0].body;
    expect(body).toMatchObject({ to: PRIMARY.phone, template_name: nod.card.short.template });
    expect(body.parameters.body).toHaveLength(nod.card.short.slots.length);
    const [component] = body.template_components;
    expect(component).toMatchObject({ type: "button", sub_type: "url", index: "0" });
    expect(verifyLink(component.parameters[0].text, { secret: ENV.NOD_LINK_SECRET!, now: ctx.now() })).toMatchObject({ ok: true, claims: { m: PRIMARY.id } });
  });

  test("config check: card.template must name one of the two cards; the short body uses one slot per card.short.slots", () => {
    const problems = (edit: (r: Obj) => void) => {
      const raw = structuredClone(rawConfig()) as Obj;
      edit(raw);
      try {
        parseConfig(raw as never);
      } catch (e) {
        if (e instanceof ConfigError) return e.problems.join("\n");
        throw e;
      }
      return "";
    };
    expect(problems(() => {})).toBe("");
    expect(problems((r) => (r.nod.card.template = "nod_other"))).toMatch(/neither card.full_template nor card.short.template/);
    expect(problems((r) => r.nod.card.short.slots.pop())).toMatch(/card.short.body must use/);
    expect(problems((r) => r.nod.card.short.slots.push("guest"))).toMatch(/card.short/);
  });
});

describe("template languages (KJ11)", () => {
  test("Malay and Tamil guests fall back to the English templates; Hindi keeps its own", () => {
    const fb = nod.kipps.template_lang_fallback;
    for (const lang of ["ms", "ta"]) {
      expect(guestTemplate(nod.kipps, lang)).toBe(nod.kipps.guest_template.replace("{lang}", fb));
      expect(csatTemplate(nod, lang)).toBe(nod.csat.template.replace("{lang}", fb));
    }
    expect(guestTemplate(nod.kipps, "hi")).toBe(nod.kipps.guest_template.replace("{lang}", "hi"));
  });
});
