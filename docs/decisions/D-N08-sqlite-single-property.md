# D-N08. SQLite for one property; Postgres with per-property access rules for many

Status: accepted, 16 December 2026.

## Context

The demo runs one fictional property in one container.

## Decision

The mock property system uses SQLite on the named volume `nod-data`, behind a `PmsPort` interface. Several properties would move to Postgres, with access rules per property in the database, behind the same port.

## Consequences

No database server to run. The port keeps the change local.

## Undo

Copy the volume; the file is the whole database.
