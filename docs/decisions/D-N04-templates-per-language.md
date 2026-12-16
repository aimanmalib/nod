# D-N04. Message templates: submitted on connection day, one name per language

Status: accepted, 16 December 2026.

## Context

WhatsApp only delivers approved templates outside the 24-hour window. The `send-template` body we use has no language field.

## Decision

Templates are submitted for approval the day the number is connected. Each language has its own template name with a suffix: `_en`, `_hi`, `_ms`.

## Consequences

Choosing the template name chooses the language. The template texts live in `kipps/templates/`.

## Undo

A template that is rejected falls back to the English one.
