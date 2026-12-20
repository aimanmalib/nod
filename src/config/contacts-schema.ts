import { z } from "zod";
import { STATES } from "@/src/escalation/machine";
import { apiPath, key } from "./atoms";

// Kipps Contacts config (D-N15, D-N17, D32): the guest's contact is saved with custom fields, carries a `stage` that follows
// the request, gets the duty assignee while a manager is asked, and is tagged when a request is final.

const field = z.object({ name: z.string().min(1), type: z.string().min(1) });
const word = z.string().regex(/^[a-z0-9_]+$/, "a lower-case word");

/** The stage field is a Kipps single_select: its options are created with the field. */
const stageField = field.extend({ type: z.literal("single_select"), options: z.array(word).min(2) });

export const contactsSchema = z
  .object({
    /** Server writes to the Contacts API. Off = no call; the agent's Tag Contact (contact_tag in check_status) still works. */
    enabled: z.boolean(),
    /** Tag pattern with {type} and {outcome}, for the built-in Tag Contact function and the server's tag on a final request. */
    tag: z.string().regex(/^[a-z0-9:_-]*\{type\}[a-z0-9:_-]*\{outcome\}[a-z0-9:_-]*$/, "a tag with {type} and {outcome}"),
    /** Contacts list (GET ?<phone_query>=, POST; PATCH <id>/), custom field definitions (GET, POST), org members (GET). */
    paths: z.object({ contacts: apiPath, fields: apiPath, assignees: apiPath }),
    phone_query: z.string().min(1),
    /** How many list pages the X2b snapshot script may read when it matches by hashed id (scripts/kipps-contact-snapshot.mjs). */
    snapshot_pages_max: z.number().int().positive().optional(),
    /** Key names in Kipps request and answer bodies. */
    body: z.object({ phone: key, tags: key, fields: key, field_name: key, field_type: key, field_options: key, assignee: key }),
    /** Nod's values and the custom field (name and type) each is saved under in Kipps. */
    fields: z.object({
      booking_code: field,
      room: field,
      guest_lang: field,
      last_request: field,
      request_status: field,
      csat: field,
      stage: stageField,
    }),
    /** The stage written on the contact: `lookup` when a stay is found, then one per request state (machine.ts STATES);
     * `stays_open` for an expiry that leaves the request with a person; `reopened` for a request opened again. */
    stage: z.object({
      lookup: word,
      by_state: z.object(Object.fromEntries(STATES.map((s) => [s, word])) as Record<(typeof STATES)[number], typeof word>),
      stays_open: word,
      reopened: word,
    }),
    /** While the stage is one of `on_stages` the contact's assignee is the org member named `member` (empty = the first one
     * Kipps lists). No member = the assignee is left alone and the save says so. */
    assignee: z.object({ member: z.string(), on_stages: z.array(word).min(1) }),
    /** guest_context (D38): the saved fields the agent may read back by the sender's number. The booking code and the
     * rating are never among them: the booking code is what lookup_booking asks for before anything private. */
    read: z.object({ fields: z.array(z.enum(["room", "guest_lang", "stage", "last_request", "request_status"])).min(1) }),
    /** The Kipps dashboard page where contacts and their tags are seen; /board links to it. */
    dashboard_url: z.string().url(),
  })
  .superRefine((c, ctx) => {
    const options = new Set(c.fields.stage.options);
    const used = [c.stage.lookup, c.stage.stays_open, c.stage.reopened, ...Object.values(c.stage.by_state), ...c.assignee.on_stages];
    for (const s of used) if (!options.has(s)) ctx.addIssue({ code: "custom", message: `stage "${s}" is not an option of fields.stage` });
  });
