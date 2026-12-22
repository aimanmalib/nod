# n8n: the follow-up ladder

`nod-follow-up.json` is an n8n workflow that sends Nod's SLA follow-up messages through Kipps. Nod decides **what** is due and
**when** (one ladder in `src/escalation/sla.ts`); the flow only delivers it and reports back. Decision: D-N16.

**State: offline.** Checked by tests, not run inside n8n. The running Nod sends the ladder from its own timer.

## What it does

1. **Every minute**: a schedule trigger.
2. **Read due steps**: `GET https://nod.sasateguh.com/api/followup/due` with `Authorization: Bearer <NOD_ADMIN_TOKEN>`.
   The answer is `{ ok, runner, items: [{ id, escalation_id, action, kind, to, template_name, parameters: { body } }] }`.
3. **Split due steps**: one item per step.
4. **Which step**: a switch on `action`, one branch for each ladder step:
   - `remind_primary`: the manager card again, to the duty manager
   - `notify_backup`: the manager card to the backup manager
   - `update_guest`: the guest's "still open" update, in the guest's language template
   - `voice_call`: a Kipps Voice Agent call to the duty manager (only queued when `sla.voice_enabled` is on)
   - `expire`: the guest's closing update
5. **Send**: templates go to Kipps `POST /integrations/whatsapp-agent/send-template/` with the body Nod prepared; the call
   uses the official Kipps node (`n8n-nodes-kipps`, Voice Agent). Senders continue on error, so a failure is reported too.
6. **Report back to Nod**: `POST /api/followup/ack` with `{ id, ok, detail }`. Reporting the same step twice is safe.

## Use it

1. In n8n, install the community node `n8n-nodes-kipps` (Settings → Community nodes).
2. Create two credentials, named as the flow expects:
   - **Kipps.AI account** (type *Kipps.AI API*): your Kipps API key.
   - **Nod admin token** (type *Header Auth*): name `Authorization`, value `Bearer <NOD_ADMIN_TOKEN>`.
3. Import `nod-follow-up.json` (Workflows → Import from file). If your Nod is not at `nod.sasateguh.com`, change the URL in
   **Read due steps** and **Report back to Nod**.
4. In **Call duty manager**, pick your voicebot.
5. Set `sla.runner` to `"n8n"` in `config/nod.json` and restart Nod. From then on the server's timer still moves each request
   along the ladder, but it stops sending: the messages wait for this flow. Activate the workflow.

To hand sending back to the server, set `sla.runner` to `"server"`. Steps already queued stay in `/api/followup/due` until the
flow reports them.

## Why templates use the HTTP Request node

In `n8n-nodes-kipps` 1.1.0 the WhatsApp branch builds the template values from an empty object and never reads the mapped
parameters, so a template would be sent with empty `{{1}}`, `{{2}}` slots (`evidence/n8n/node-types.json`). The HTTP Request
node sends the same request with the same *Kipps.AI API* credential and Nod's parameters. The voice call has no such problem
and uses the Kipps node.

## Limits

- The flow is checked by `tests/unit/n8n-workflow.test.ts` (node types, URLs, branches, no secrets) and the endpoints by
  `tests/unit/followup-route.test.ts`. It has not been run inside a live n8n instance; see `docs/LIMITS.md`.
- Guest numbers live only in Nod's memory (D-N11). A step whose guest number is gone after a restart is closed as failed
  (`recipient_gone`) instead of being sent.
