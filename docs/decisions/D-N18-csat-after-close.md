# D-N18. One satisfaction question after a request closes

Status: accepted, 17 December 2026.

## Context

PRD §3.2 G-c asks for one 1–5 question after a request is closed, as the FOLLOW-UP step after SAVE (Kipps Contacts, D-N17)
and ACTION (the decision card). The template `nod_csat_<lang>` and `config/nod.json` `csat` already existed; nothing sent it.

## Decision

- **Scheduled with the close.** Every decision closes the request inside one transaction (`decideByLink`); the same
  transaction writes one row in `csat_surveys` with `due_at` = now + `csat.delay_min` minutes (judge mode's fast clock
  shortens the minute like the ladder's). A rolled-back decision schedules nothing.
- **Sent by a timer in the server process** (the D-N09 pattern): the due time is in the database, so the first tick after a
  restart sends what came due while the server was down. A row is claimed (`sent_at`) before the template goes out, so it
  is sent at most once; a failed send is recorded, not retried.
- **Only the guest who started the chat.** The number comes from memory (D-N11); without it (after a restart) the question
  is skipped and `csat.skipped no_contact` is logged.
- **The answer comes back through the agent**: a new API function `record_csat(escalation_id, score, phone)`. Only a whole
  number from 1 to 5 for a question that was sent is kept; a later answer replaces the earlier one. The score goes on the
  guest's Kipps contact (custom field `csat`) and in the event `csat.recorded`. The agent's ten rules are unchanged; one
  "How to fill" line names the function.
- `CsatStore.summary()` gives the board its KPI (questions sent, answers, median score).

## Consequences

The Kipps agent needs `record_csat` added as an API function, and `nod_csat_en` / `nod_csat_hi` approved, before a real guest
is asked. The question is sent by the server even when `sla.runner` is `n8n` (only the ladder is handed to n8n, D-N16).

## Undo

Remove the `scheduleCsat` call in `src/escalation/decide.ts`; the table and function can stay.
