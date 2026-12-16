# D-N14. Hinglish guests receive the English template

Status: accepted, 16 December 2026.

## Context

Hinglish written in Latin script risks template rejection for language mismatch.

## Decision

Guests who write Hindi in Devanagari receive `_hi` templates; guests who write Hinglish receive `_en`. Inside the conversation the agent still replies in Hinglish.

## Consequences

Template approval stays predictable.

## Undo

Add a Hinglish template later if one is approved.
