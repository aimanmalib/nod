# D-N19. The Kipps Voice Agent call to the duty manager

Status: accepted, 17 December 2026. The route in use is `web_call`, which places no call (D117, 22 December 2026).

## Context

PRD §3.2 G-v and H8 put a voice call on the follow-up ladder: when the duty manager has not answered the card or the
backup page, the Kipps Voice Agent phones the duty manager and reads the card. Until now the `voice_call` step was only
logged as skipped, and with `sla.runner` `n8n` the call was left to the n8n flow. No voice number is bought yet (S8, KJ5),
so the code must be testable against a fake Kipps and stay off in config.

## Decision

- **The server places the call** in `src/kipps/voice.ts` on the ladder's `voice_call` step: `POST /speech/phone-call/` to
  the primary manager in `state/managers.json`. The body keys are the ones the official `n8n-nodes-kipps` 1.1.0 node sends
  (`voicebot`, `to_phone_number`, `room_name`, `call_origin`, `call_end_status`); all of them, the path, the voicebot id and
  the room name pattern (`nod-{id}`) live in `config/nod.json` `kipps.voice`.
- **The script is the card read aloud**: the card's seven text slots plus the manager's name, with "please say approve,
  decline or take over" in place of the link. The official node has no field for call context, so `kipps.voice.body.script`
  is `null`: the script is built and counted (`voice.call_placed` `words`) but sent only once a key is measured (J19).
- **Gated twice.** Nothing is called while `sla.voice_enabled` is `false` (the ladder logs the step as skipped). When it is
  on, a call is still skipped and logged (`voice.call_skipped`) for a judge booking (the judge plays the manager in the
  chat), without a primary manager, or without a voicebot id. The call counts against the credit use `voice_call`, which
  `config/budget.json` lists in `guard.stops`, so it stops above the judge reserve.
- **A failed call never stops the ladder.** It is logged as `voice.call_failed` with the reason; the next step (expire)
  still comes due.
- **The manager's answer comes back through `voice_decision`** (`kipps/functions.json`, gate G-v). It answers
  `gate_closed` while voice is off, and decides only a request whose voice step has fired (state `voice`), so the voice agent
  cannot decide a request it was not called about. The spoken word maps through `kipps.voice.decisions` (approve, decline,
  take over); a decline takes the reason named, else the type's first decline reason. The decision runs through the same
  transaction as the decision page (`decideAs`, split out of `decideByLink`), recorded as `voice:<manager id>`; the guest's
  update and the satisfaction question follow as for a page decision.

## Consequences

- Turning the call on needs a voice number and a Kipps voice agent (J19): set `kipps.voice.voicebot_id`, add
  `voice_decision` to the voice agent as an API function, then `sla.voice_enabled: true`.
- With `sla.runner` `n8n` the call stays n8n's (its *Call duty manager* node); the server does not call as well.

## Undo

`sla.voice_enabled: false` (the default). The module and the function can stay.
