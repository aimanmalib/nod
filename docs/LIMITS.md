# Limits

What Nod does not do yet, why, and what lifts each limit. Measured facts are in `evidence/`; decisions in `docs/02-DECISIONS.md`.

## Kipps Contacts: switched on, the agent must pass the number

- **What works.** The server creates six custom fields and saves one contact per guest number (lookup, every request status,
  the final outcome as the tag `nod:<type>:<outcome>`), tested against a fake Kipps (D-N17) and written once live: six fields
  created, one fictional contact created and then updated with its first tag and fields kept
  (`evidence/contacts/live-20261217.json`). `config/nod.json` `kipps.contacts.enabled` is `true`. The agent can also tag with
  the built-in Tag Contact function, using the `contact_tag` that `check_status` returns (D-N15).
- **The number comes from the agent.** Without `phone` in the function call nothing is saved (`kipps.contact_skipped`
  `no_contact`); after a restart the server no longer knows open requests' numbers (D-N11). No real guest chat has passed a
  number yet: that needs the WhatsApp number connected to the agent.
- **New contacts show the source `CSV`**, the API's default; Nod does not set a source.
- **Credits.** The wallet path answers 404 to the API key, so the spend of these calls is read in the dashboard, not by API.

## Satisfaction question: built and tested, not yet sent to a real guest

- **What works.** A closed request schedules one 1–5 question (`nod_csat_<lang>`) `csat.delay_min` later; the server timer
  sends it once, also after a restart, and `record_csat` keeps the answer on the guest's Kipps contact (D-N18). Tested
  against a fake Kipps.
- **What does not yet.** The templates `nod_csat_en` and `nod_csat_hi` are not approved and `record_csat` is not yet added to
  the live agent, so no real guest has been asked. After a restart the question is skipped for guests whose number the
  server no longer holds (D-N11). Malay guests get the English template.

## n8n follow-up flow: checked, not run in n8n

- **What works.** `n8n/nod-follow-up.json` reads `GET /api/followup/due`, sends each ladder step through Kipps and reports on
  `POST /api/followup/ack` (D-N16). The endpoints are tested on the real route handlers; the flow file is tested for node
  types measured in the published packages, URLs, one branch per ladder step and the absence of secrets.
- **What does not.** No n8n instance runs on our host, so the flow has not sent a message from inside n8n. The default
  `sla.runner` is `"server"`.
- **Kipps node.** `n8n-nodes-kipps` 1.1.0 sends template parameters empty, so the flow sends templates with the HTTP Request
  node and the Kipps credential (`evidence/n8n/node-types.json`).
- **Lifting it.** Import the flow into an n8n instance, set `sla.runner` to `"n8n"`, and record one ladder run.
