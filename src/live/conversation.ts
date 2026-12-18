// The WhatsApp conversation as Kipps returns it from GET /integrations/whatsapp-conversation-by-number/ (shape measured 17 Dec 2026:
// { results: [{ phone_number, messages: [{ role, content, created_at, ... }], has_more_messages }] }). The phone filter in the query
// was not honoured in that reading, so the conversation is picked here by number. Only role, text and time leave this module.

export type ChatLine = { from: "guest" | "agent"; text: string; at: string };

export type Conversation = { found: boolean; lines: ChatLine[]; truncated: boolean };

const digits = (s: string) => s.replace(/\D/g, "");

/** Kipps writes times without a zone; they are UTC. */
export function utc(at: string): string {
  const t = /[zZ]|[+-]\d\d:?\d\d$/.test(at) ? at : `${at}Z`;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

type Raw = { phone_number?: unknown; messages?: unknown; has_more_messages?: unknown };

/** The conversations in one or more pages of the answer. */
export const conversationsOf = (pages: unknown[]): Raw[] =>
  pages.flatMap((p) => {
    const r = (p as { results?: unknown })?.results;
    return Array.isArray(r) ? (r.filter((x) => x && typeof x === "object") as Raw[]) : [];
  });

const findConversation = (pages: unknown[], guestPhone: string): Raw | undefined => {
  const want = digits(guestPhone);
  return conversationsOf(pages).find((x) => typeof x.phone_number === "string" && want && digits(x.phone_number) === want);
};

/** The guest's conversation, as lines in time order. A role other than "user" is the agent (AI reply, template or manual reply). */
export function pickConversation(pages: unknown[], guestPhone: string): Conversation {
  const c = findConversation(pages, guestPhone);
  if (!c) return { found: false, lines: [], truncated: false };
  const raw = Array.isArray(c.messages) ? (c.messages as Record<string, unknown>[]) : [];
  const lines = raw
    .map((m) => ({
      from: m.role === "user" ? ("guest" as const) : ("agent" as const),
      text: typeof m.content === "string" ? m.content : "",
      at: typeof m.created_at === "string" ? utc(m.created_at) : "",
    }))
    .filter((l) => l.at)
    .sort((a, b) => a.at.localeCompare(b.at));
  return { found: true, lines, truncated: c.has_more_messages === true };
}

/** Field names of the guest's message stored at `at` (the measured shape of an audio message, values left behind). */
export function messageFields(pages: unknown[], guestPhone: string, at: string): string[] {
  const c = findConversation(pages, guestPhone);
  const raw = Array.isArray(c?.messages) ? (c.messages as Record<string, unknown>[]) : [];
  const m = raw.find((r) => r.role === "user" && typeof r.created_at === "string" && utc(r.created_at) === at);
  return m ? Object.keys(m).sort() : [];
}
