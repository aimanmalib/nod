# D-N15. Kipps Contacts become core, not gated

Status: accepted, 16 December 2026.

## Context

The selection email made both channels mandatory (Kipps CMS and the WhatsApp agent) and said judges look for meaningful use of both Contacts and the agent.

Supersedes: the product spec §3.2, gated order item 4 (Contacts hand-back was gated).

## Decision

When an escalation closes, the agent tags the contact `nod:<type>:<outcome>` with the built-in Tag Contact function. If the Contacts API is available, the server also updates contact attributes (`guest_lang`, `booking_code`, `last_outcome`). This is built before the end-to-end milestone.

## Consequences

Each guest's history is visible in Kipps, not only on our board. Without the Contacts API, tags alone are used and the limit is written in `docs/LIMITS.md`.

## Undo

Remove the tag rule from `kipps/agent.md`.
