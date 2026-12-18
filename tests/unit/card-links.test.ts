import { describe, expect, test } from "vitest";
import { settings } from "@/src/config/load";
import { buildCard, needLabel, SLOTS, wordCount, type CardInput } from "@/src/escalation/card";
import { consumeLink, linkSecret, linkUrl, signLink, verifyLink } from "@/src/escalation/links";
import { desk, req, T0 } from "./escalation-fixture";

// H2: the card is one paragraph of at most card.max_words words; H3: no slot is empty; D-N02: decision links are signed,
// expire after links.ttl_min and work once.

// The eight-slot card (a draft on Meta's side since D44, still built when card.template names it).
const card = { ...settings.nod.card, template: settings.nod.card.full_template };
const SECRET = "s".repeat(32);
const now = new Date(T0);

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

describe("manager card (H2, H3)", () => {
  test("fills the eight template slots in order, on one line, within the word limit", () => {
    const c = buildCard(input(), card);
    if (!c.ok) throw new Error("card should build");
    expect(c.params).toHaveLength(8);
    expect(c.template).toBe(card.template);
    expect(c.words).toBeLessThanOrEqual(card.max_words);
    expect(c.body).not.toMatch(/\{\{\d\}\}/);
    expect(c.params[2]).toBe("101");
  });

  test("line breaks and tabs inside a slot become single spaces", () => {
    const c = buildCard(input({ ask: "AC broken\n\nplease\tmove me" }), card);
    expect(c.ok && c.params[3]).toBe("AC broken please move me");
  });

  test("an empty or blank slot stops the card and names the slot", () => {
    const c = buildCard(input({ room: "  ", tried: "" }), card);
    expect(c).toEqual({ ok: false, missing: ["room", "tried"] });
    for (const k of SLOTS) expect(buildCard(input({ [k]: "" }), card)).toEqual({ ok: false, missing: [k] });
  });

  test("long free text is shortened to fit; the link and the room never are", () => {
    const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" ");
    const c = buildCard(input({ ask: long, tried: long, policy: long }), card);
    if (!c.ok) throw new Error("card should build");
    expect(c.words).toBe(card.max_words);
    expect(c.params[7]).toBe("https://example.test/d/abc.def");
    expect(c.params[2]).toBe("101");
    expect(c.params[3]).toMatch(/…$/);
    for (const i of [3, 4, 5]) expect(wordCount(c.params[i]), `slot ${i + 1} keeps some words`).toBeGreaterThan(5);
  });

  test("the word count is what WhatsApp shows: words split on spaces", () => {
    expect(wordCount("Nod: decision needed (P1, room move).")).toBe(6);
    expect(wordCount("  ")).toBe(0);
  });
});

describe("decision links (D-N02)", () => {
  const who = { escalation_id: "esc_abcdefghijklmnop", manager_id: "mgr_primary" };
  const ttl = settings.nod.links.ttl_min;

  test("a fresh link verifies and carries the escalation, the manager and the expiry", () => {
    const { token, claims } = signLink(who, { secret: SECRET, ttlMin: ttl, now });
    const v = verifyLink(token, { secret: SECRET, now });
    expect(v).toEqual({ ok: true, claims });
    expect(claims).toMatchObject({ e: who.escalation_id, m: who.manager_id, x: T0 + ttl * 60_000 });
    expect(claims.n).toMatch(/^lnk_[a-p]{16}$/);
  });

  test("a link expires at links.ttl_min", () => {
    const { token } = signLink(who, { secret: SECRET, ttlMin: ttl, now });
    expect(verifyLink(token, { secret: SECRET, now: new Date(T0 + ttl * 60_000 - 1) }).ok).toBe(true);
    expect(verifyLink(token, { secret: SECRET, now: new Date(T0 + ttl * 60_000) })).toEqual({ ok: false, reason: "expired" });
  });

  test("a changed claim, another secret or a broken token is refused", () => {
    const { token } = signLink(who, { secret: SECRET, ttlMin: ttl, now });
    const [body, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), m: "mgr_other" })).toString("base64url");
    expect(verifyLink(`${forged}.${sig}`, { secret: SECRET, now })).toEqual({ ok: false, reason: "bad_signature" });
    expect(verifyLink(token, { secret: "t".repeat(32), now })).toEqual({ ok: false, reason: "bad_signature" });
    expect(verifyLink(`${body}.${sig.slice(0, -2)}`, { secret: SECRET, now })).toEqual({ ok: false, reason: "bad_signature" });
    for (const bad of ["", "abc", "a.b.c", `${body}.`]) expect(verifyLink(bad, { secret: SECRET, now }).ok).toBe(false);
  });

  test("a link works once: the second use is refused", () => {
    const { db, store } = desk();
    const e = store.open(req());
    const { token } = signLink({ ...who, escalation_id: e.id }, { secret: SECRET, ttlMin: ttl, now });
    expect(consumeLink(db, token, { secret: SECRET, now }).ok).toBe(true);
    expect(consumeLink(db, token, { secret: SECRET, now })).toEqual({ ok: false, reason: "used" });
    expect(verifyLink(token, { secret: SECRET, now }).ok).toBe(true); // opening the page still shows it read-only
  });

  test("a missing or short secret stops the server instead of signing weak links", () => {
    expect(() => linkSecret(undefined)).toThrow(/NOD_LINK_SECRET/);
    expect(() => linkSecret("short")).toThrow(/at least 32/);
    expect(linkSecret(SECRET)).toBe(SECRET);
  });

  test("the card link is the site origin, the configured path and the token", () => {
    expect(linkUrl("https://example.test/", settings.nod.links.path, "tok")).toBe(`https://example.test${settings.nod.links.path}tok`);
  });
});
