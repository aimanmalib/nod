# D-N17. The server saves each guest as a Kipps contact with custom fields

Status: accepted, 17 December 2026.

Supersedes: D-N15 in part (the attribute update gated on an unknown endpoint, `kipps.contacts.update_path`).

## Context

Spike S5 tried `/contacts/` and `/kipps/contacts/` and got 404, so D-N15 kept Contacts to the agent's Tag Contact function. A
later read-only check with the same key (`evidence/spikes/S5.json` `recheck`) found the Contacts API: `GET /api/v1/contacts/contacts/` answers 200
with a paginated list, and `GET /api/v1/contacts/custom-fields/` answers 200. The selection email asks for meaningful use of
both Contacts and the WhatsApp agent, and for a workflow that saves, acts and follows up.

## Decision

Kipps Contacts are Nod's SAVE step. The server creates six custom fields once (`booking_code`, `room`, `guest_lang`,
`last_request`, `request_status`, `csat`) and upserts one contact per guest number: it looks the number up, PATCHes the
contact it finds (old tags and fields kept), or POSTs a new one. It writes after `lookup_booking` finds a stay, after a request
opens, after every ladder step and after a decision or expiry. A final request also gets the tag `nod:<type>:<outcome>`.
The agent passes the chat's number as `phone`; it stays in memory (D-N11). Paths, query, body keys and field names are in
`config/nod.json` `kipps.contacts`; `enabled` switches the calls on.

## Consequences

Each guest's stay, latest request and outcome are visible in the Kipps dashboard, not only on Nod's board. The request bodies
are an informed guess until the first live write (J6) and are corrected in config, not code. Each write costs one or two API
calls; failures are logged and never block the guest's answer.

## Undo

Set `kipps.contacts.enabled` to `false`. The agent's Tag Contact (`contact_tag` in `check_status`) keeps working.
