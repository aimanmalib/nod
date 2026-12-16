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
