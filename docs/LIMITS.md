# Limits

What Nod does not do yet, why, and what lifts each limit. Measured facts are in `evidence/`; decisions in `docs/02-DECISIONS.md`.

## Kipps Contacts: tags only, no contact fields

- **What works.** When a request is final, the agent tags the guest's contact `nod:<type>:<outcome>` with the built-in Tag
  Contact function, using the `contact_tag` that `check_status` returns (D14, D-N15).
- **What does not.** The server does not write the contact's custom fields (`guest_lang`, `booking_code`, `last_outcome`).
  Spike S5 (`evidence/spikes/S5.json`) found no Contacts API answering the Kipps key; the documentation describes contacts as
  dashboard features (manual add, CSV upload, custom fields). Each final request logs `kipps.contact_skipped` with
  `no_contacts_api`.
- **When the tag lands.** The agent tags when the guest next writes and the agent calls `check_status`. A guest who never
  writes again after the update keeps an untagged contact.
- **Whether the plan allows Tag Contact** shows when it is switched on in the agent (`kipps/APPLY.md` steps 6 and 9).
- **Lifting it.** Put the endpoint's path in `config/nod.json` `kipps.contacts.update_path`. The server then posts
  `{ phone, tag, attributes }` after each final request; check that body against the endpoint's documentation first.

## n8n follow-up flow: checked, not run in n8n

- **What works.** `n8n/nod-follow-up.json` reads `GET /api/followup/due`, sends each ladder step through Kipps and reports on
  `POST /api/followup/ack` (D-N16). The endpoints are tested on the real route handlers; the flow file is tested for node
  types measured in the published packages, URLs, one branch per ladder step and the absence of secrets.
- **What does not.** No n8n instance runs on our host, so the flow has not sent a message from inside n8n. The default
  `sla.runner` is `"server"`.
- **Kipps node.** `n8n-nodes-kipps` 1.1.0 sends template parameters empty, so the flow sends templates with the HTTP Request
  node and the Kipps credential (`evidence/n8n/node-types.json`).
- **Lifting it.** Import the flow into an n8n instance, set `sla.runner` to `"n8n"`, and record one ladder run.
