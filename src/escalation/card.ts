import type { NodConfig } from "@/src/config/schema";

// The manager's decision card: the eight parameters of the WhatsApp template in config/nod.json card.body (PRD §5.4).
// Rules a card must pass before it is sent: every parameter filled (H3), no line breaks or tabs in a parameter (WhatsApp
// rejects them), and the whole body at most card.max_words words (H2). Long free text is shortened, never the link.

export type CardInput = {
  /** "P1, room move" */
  need: string;
  /** "Sharma (NOD-1004)" */
  guest: string;
  room: string;
  /** What the guest asks, in English. */
  ask: string;
  /** What the desk already tried. */
  tried: string;
  /** The policy clause that sent it to a person. */
  policy: string;
  /** The suggested answer, in English. */
  suggested: string;
  /** The signed decision link (./links.ts). */
  link: string;
};

export const SLOTS: readonly (keyof CardInput)[] = ["need", "guest", "room", "ask", "tried", "policy", "suggested", "link"];

/** Slots that may be shortened to fit the word limit, longest first. */
const SHORTENABLE: readonly (keyof CardInput)[] = ["ask", "tried", "policy", "suggested"];

export type Card =
  | { ok: true; template: string; params: string[]; body: string; words: number; /** URL button parameter (short card). */ button?: string }
  | { ok: false; missing: (keyof CardInput)[] };

/** One line: whitespace runs (line breaks, tabs, repeated spaces) become one space. */
export const oneLine = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

export const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

export const render = (body: string, params: string[]) => body.replace(/\{\{(\d+)\}\}/g, (_, n) => params[Number(n) - 1] ?? "");

/** "room_move" + "P1" → "P1, room move" */
export const needLabel = (priority: string, type: string) => `${priority}, ${type.replace(/_/g, " ")}`;

function shorten(text: string, words: number): string {
  const all = text.split(" ");
  return all.length <= words ? text : `${all.slice(0, Math.max(1, words)).join(" ")}…`;
}

/** The last path segment of the decision link: what the short card's URL button appends to its fixed address. */
export const linkToken = (link: string) => link.slice(link.lastIndexOf("/") + 1);

/**
 * The card config/nod.json card.template names: the eight-slot card (link in the body) or the short card (card.short: at
 * most five slots; the link in its own slot, or its token in a URL button when card.short.button is set — KJ11, D44). Every
 * slot the chosen card uses, and the link, must be filled.
 */
export function buildCard(input: CardInput, card: NodConfig["card"]): Card {
  const isShort = card.template === card.short.template;
  const slots: readonly (keyof CardInput)[] = isShort ? card.short.slots : SLOTS;
  const template = isShort ? card.short.body : card.body;
  const p = Object.fromEntries(SLOTS.map((k) => [k, oneLine(input[k])])) as CardInput;
  // H3 holds for every card: the short card sends fewer slots, but the decision page it links to shows all eight (D44).
  const missing = SLOTS.filter((k) => !p[k]);
  if (missing.length) return { ok: false, missing };

  const shortenable = SHORTENABLE.filter((k) => slots.includes(k));
  const draw = () => render(template, slots.map((k) => p[k]));
  let body = draw();
  while (wordCount(body) > card.max_words) {
    const over = wordCount(body) - card.max_words;
    const longest = [...shortenable].sort((a, b) => wordCount(p[b]) - wordCount(p[a]))[0];
    const have = longest ? wordCount(p[longest]) : 0;
    if (have <= 1) throw new Error(`card body is ${wordCount(body)} words even with every free-text slot at one word`);
    // At most halve one slot per pass, so the cut is shared between long slots instead of erasing the first one.
    p[longest] = shorten(p[longest], Math.max(Math.ceil(have / 2), have - over));
    body = draw();
  }
  const params = slots.map((k) => p[k]);
  const out = { ok: true as const, template: card.template, params, body, words: wordCount(body) };
  return isShort && card.short.button ? { ...out, button: linkToken(p.link) } : out;
}
