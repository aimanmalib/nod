# Limits

What Nod does not do yet, why, and what lifts each limit. Measured facts are in `evidence/`; decisions in `docs/02-DECISIONS.md`.

## Kipps Contacts: written by the server, not yet switched on live

- **What works.** The server creates six custom fields and saves one contact per guest number (lookup, every request status,
  the final outcome as the tag `nod:<type>:<outcome>`), tested against a fake Kipps (D-N17). The agent can also tag with the
  built-in Tag Contact function, using the `contact_tag` that `check_status` returns (D-N15).
- **What is not proven yet.** The Contacts list and custom field list answer 200 to our key (`docs/P0.md` S5, `evidence/spikes/S5.json` `recheck`), but no contact has
  been written live: the request bodies (`phone_number`, `tags`, `custom_fields`, `name`, `field_type`) are an informed guess.
  `config/nod.json` `kipps.contacts.enabled` stays `false` until the first live write.
- **The number comes from the agent.** Without `phone` in the function call nothing is saved (`kipps.contact_skipped`
  `no_contact`); after a restart the server no longer knows open requests' numbers (D-N11).
- **Lifting it.** Write one fictional contact live, read it back, correct `kipps.contacts.body` if Kipps names a key
  differently, then set `enabled` to `true`.

## n8n follow-up flow: checked, not run in n8n

- **What works.** `n8n/nod-follow-up.json` reads `GET /api/followup/due`, sends each ladder step through Kipps and reports on
  `POST /api/followup/ack` (D-N16). The endpoints are tested on the real route handlers; the flow file is tested for node
  types measured in the published packages, URLs, one branch per ladder step and the absence of secrets.
- **What does not.** No n8n instance runs on our host, so the flow has not sent a message from inside n8n. The default
  `sla.runner` is `"server"`.
- **Kipps node.** `n8n-nodes-kipps` 1.1.0 sends template parameters empty, so the flow sends templates with the HTTP Request
  node and the Kipps credential (`evidence/n8n/node-types.json`).
- **Lifting it.** Import the flow into an n8n instance, set `sla.runner` to `"n8n"`, and record one ladder run.
