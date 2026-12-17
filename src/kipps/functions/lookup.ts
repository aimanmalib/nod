import { contactsOn, saveContact } from "../contacts";
import { textsFor, fill } from "../texts";
import { bad, ok, text, type Fn } from "./shape";

// lookup_booking(booking_code, last_name, lang): how a guest proves who they are. Both must match (case and spacing ignored);
// a code alone never opens a booking. The answer carries only what the guest already knows about their own stay.
// A found stay is saved on the guest's Kipps contact (booking code, room, language, stage new) when the agent passes `phone` (D-N17).

export const lookupBooking: Fn = (ctx, input) => {
  const code = text(input.booking_code);
  const last = text(input.last_name);
  if (!code || !last) return bad("missing_parameters", "booking_code and last_name are both required");
  const { t } = textsFor(ctx.langs, text(input.lang) || undefined, ctx.nod.kipps.template_lang_fallback);
  const b = ctx.pms.verify(code, last);
  if (!b || b.status !== "booked") return ok({ found: false, reply: t.lookup.not_found });
  const lang = text(input.guest_lang) || text(input.lang) || b.lang;
  const phone = text(input.phone) || undefined;
  const save = contactsOn(ctx, phone) ? () => saveContact(ctx, phone, { booking_code: b.code, room: b.room, guest_lang: lang, stage: ctx.nod.kipps.contacts.stage.lookup }, [], { booking_code: b.code }) : undefined;
  return ok({
    found: true,
    booking: { code: b.code, first_name: b.guest_name.split(/\s+/)[0], guest_name: b.guest_name, room: b.room, room_type: b.room_type, check_in: b.check_in, check_out: b.check_out, nights: b.nights, lang: b.lang },
    reply: fill(t.lookup.found, { room: b.room, check_out: b.check_out }),
  }, save);
};
