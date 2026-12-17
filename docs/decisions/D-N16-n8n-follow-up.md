# D-N16. The follow-up ladder can be sent by an n8n flow

Status: accepted, 17 December 2026.

Supersedes: the product spec §3.3 (n8n out of scope).

## Context

The selection email invites building "via direct API or through integrations like n8n", and Kipps publishes an official n8n
node. Nod's SLA ladder (remind, page the backup, update the guest, call, expire) is the part of the product that is a
schedule, which is what n8n is for. The ladder must still have one owner, survive restarts (D-N09) and keep phone numbers out
of storage (D-N11).

## Decision

- `config/nod.json` `sla.runner` chooses who sends a fired ladder step: `"server"` (default) or `"n8n"`.
- The in-process timer keeps deciding which step is due and moving the escalation, in both modes. With `"n8n"`, the same
  effect code runs with a client that writes each message to a `followup_outbox` table instead of calling Kipps, so both
  runners send exactly the same templates to the same people.
- `GET /api/followup/due` returns the open outbox steps with the recipient's number looked up at read time;
  `POST /api/followup/ack` records the result once (a repeat is a no-op). Both need the admin token.
- The outbox stores a manager id or the escalation id, never a number.
- `n8n/nod-follow-up.json` is an exported flow (schedule → due → switch per step → Kipps → ack). No n8n server runs on our
  host; the flow is checked by tests and its canvas is rendered as an image.
- Templates are sent with n8n's HTTP Request node and the Kipps credential, because the official node 1.1.0 sends template
  parameters empty (`evidence/n8n/node-types.json`). The voice call uses the official node.

## Consequences

An operator who already runs n8n can own the follow-up schedule and see every send in n8n's history, while Nod keeps the
decisions. The first card after `request_action` and the contact update still leave from the server. A guest step queued
before a restart cannot be sent afterwards (the number was in memory) and is closed as `recipient_gone`.

## Undo

Set `sla.runner` to `"server"`. The `n8n/` folder and the two routes can be removed in a normal commit; the outbox table stays
(migrations never drop a table).
