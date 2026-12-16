# D-N03. The decision layer is deterministic, with no language model on the server

Status: accepted, 16 December 2026.

## Context

Policy must be explainable to a manager and testable to 100 %. Model calls on the server would also spend credits.

## Decision

The server decides with plain rules read from `config/`. Language understanding stays in the Kipps agent, which passes structured parameters.

## Consequences

Every rule has a table test. The same input always gives the same decision, so the scenario suite is a real gate.

## Undo

None needed; adding a model later would be a new decision.
