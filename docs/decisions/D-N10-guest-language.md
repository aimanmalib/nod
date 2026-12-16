# D-N10. Guest language: detected by the agent; server texts are fixed per language

Status: accepted, 16 December 2026.

## Context

The server must not translate by machine, and every text it sends must be checkable.

## Decision

The Kipps agent passes the guest's language as `guest_lang`. Texts the server sends come from `config/lang/<lang>.json`. An answer the manager types for a new question reaches the first guest in English with a short local introduction; the agent answers later guests in their own language.

## Consequences

Each text can be read and corrected in a file. A test checks every language has the same keys and placeholders.

## Undo

Edit or add a language file.
