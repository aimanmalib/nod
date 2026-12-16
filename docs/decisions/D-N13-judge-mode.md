# D-N13. Judge mode: a sandbox booking, a fast clock, and the decision link in the same chat

Status: accepted, 16 December 2026.

## Context

A judge has one phone and plays both the guest and the manager.

## Decision

Typing "judge mode" creates a sandbox booking `NOD-J####` (last name "Judge", room 204, broken air conditioning seeded) and returns three messages to try. The SLA clock runs fast for that booking (one minute takes 6 seconds), and when the sender's number is unknown the decision link comes back in the same chat.

## Consequences

The whole escalation, reminders included, can be judged in a few minutes.

## Undo

Values in `config/nod.json` `judge` and `fast_clock`.
