import { creditUse } from "../cards";
import { readContact } from "../contacts-api";
import type { Ctx } from "../desk";
import { answerDecision, bookingOf, unansweredDecision } from "./answered";
import { ok, text, type Fn } from "./shape";

// guest_context(phone): the agent READS the guest's Kipps contact (JG9, D38). The server saved room, language and stage on the
// contact (SAVE, ./../contacts.ts); at the start of a chat the agent asks for them by the sender's number, so a returning guest
// is greeted in their language with their room, without being asked again. Only the fields in kipps.contacts.read.fields are
// answered; the booking code never is, so anything private still waits for lookup_booking (code + last name).
// The number is used for the one GET and kept nowhere; the event carries the result and field names only (D-N11).

export const guestContext: Fn = async (ctx, input) => {
  const phone = text(input.phone);
  if (!phone) return ok({ result: "no_phone" });
  const cfg = ctx.nod.kipps.contacts;
  // A guest who asks «any news?» reaches this function (live, 22 December): a decision not told yet is the answer, once.
  const news = (code: string): Record<string, string> => {
    const esc = unansweredDecision(ctx, code);
    return esc ? { answered_request: esc.id, decision: String(esc.outcome ?? esc.state), reply: answerDecision(ctx, esc, "guest_context") } : {};
  };
  const own = bookingOf(ctx, input);
  if (!cfg.enabled) return done(ctx, { result: "unknown", reason: "contacts_off", ...news(own) });
  const r = await readContact(ctx, phone, creditUse());
  if (!r.ok) return done(ctx, { result: "unknown", reason: r.reason, ...news(own) });
  if (!r.found) return done(ctx, { result: "new", ...news(own) });
  const known: Record<string, string> = {};
  for (const k of cfg.read.fields) {
    const v = r.fields[cfg.fields[k].name];
    if (typeof v === "string" ? v.trim() : typeof v === "number") known[k] = String(v).trim();
  }
  const told = news(own || text(r.fields[cfg.fields.booking_code.name]));
  return done(ctx, Object.keys(known).length ? { result: "returning", ...known, ...told } : { result: "new", ...told });
};

function done(ctx: Ctx, body: Record<string, string>) {
  const fields = Object.keys(body).filter((k) => k !== "result" && k !== "reason");
  ctx.log.append({ kind: "kipps.contact_read", data: { result: body.result, ...(body.reason ? { reason: body.reason } : {}), fields: fields.join(",") } });
  return ok(body);
}
