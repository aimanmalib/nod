# D-N02. The signed decision page is always built; WhatsApp buttons are gated

Status: accepted, 16 December 2026.

## Context

The Kipps documentation says a function uses the phone number of the active session by default. It does not say whether the sender's number reaches our server. A money decision must not rest on text anyone can type.

## Decision

The manager always decides on `/d/<token>`, a page reached by a signed, single-use link that expires. Quick-reply buttons on the card (path A) are built only if measurements show the sender's number and the button tap reach our server.

## Consequences

Every decision has one verifiable author. Path A is extra speed, never the only route.

## Undo

Turn path A off in config; the link in the card keeps working.
