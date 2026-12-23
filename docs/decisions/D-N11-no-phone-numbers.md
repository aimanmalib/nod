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

## Amended

23 December 2026 (D162): the repository is public, and the bot's own business number is in the README so that a judge can write to
it. Guest and manager numbers stay out of git.
