# D-N09. SLA timers run in the process, with deadlines stored in the database

Status: accepted, 16 December 2026.

## Context

The reminder ladder must survive a restart without a queue or cron.

## Decision

Each open escalation stores its next deadline. A timer in the server process wakes up, acts, and stores the next one. On start it reloads every open deadline.

## Consequences

One container, fewer moving parts, safe restarts. Tests drive the clock directly.

## Undo

None needed; a restart already recovers.
