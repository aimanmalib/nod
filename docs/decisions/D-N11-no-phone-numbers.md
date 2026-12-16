# D-N11. No phone numbers in git

Status: accepted, 16 December 2026.

## Context

The repository will be public. Manager and guest numbers are personal data.

## Decision

Manager numbers live in `state/managers.json`, which git ignores. The bot's own number is read from the runtime environment. Numbers shown anywhere are masked; judge numbers are stored only as salted hashes.

## Consequences

Nothing personal is published by accident.

## Undo

Not applicable.
