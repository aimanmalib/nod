# Nod Duty Call: the Kipps Voice Agent that phones the duty manager

Agent type: **Voice Agent**, language English. Name: **Nod Duty Call**. API function: `voice_decision` from
`kipps/functions.json` (same URL pattern and header as the WhatsApp agent's functions). No phone number is bought for it:
`config/nod.json` `kipps.voice.route` says how a call starts (`docs/decisions/D-N19-voice-call.md`). It is `web_call` now (D117):
the server calls nobody, the request waits at the voice step, and the manager talks to this agent in the browser from the decision
page. The agent's id is in `kipps.voice.voicebot_id`; `voice_decision` answers `gate_closed` while `sla.voice_enabled` is
`false`. In Kipps, `escalation_id` of `voice_decision` must be optional, as in `kipps/functions.json`.

Check two fields by hand. The function's URL must hold the real secret where `kipps/functions.json` shows `{NOD_FN_SECRET}`: the
placeholder was left in once, and every decision was refused (`evidence/voice/20261222-web-test-failed-1.json`). The welcome message
is a field of its own, not part of the instructions; the platform's default is "You are a helpful assistant." Use: "Hello, this is
Nod from the front desk. The guest in room {{room}} asks: {{last_request}}. Do you approve it, decline it, or take it over?"

A call from the decision page carries three values in the address of Kipps' web frame (`config/nod.json` `kipps.voice.embed`): `room`,
`last_request` (the desk's English line, not the guest's words) and `nod_request` (a one-time code for this call). Kipps puts them in
place of the `{{name}}` words. «Start call automatically» is on in Embed > Web Integration. The welcome message was saved in the
dashboard on 22 December and heard once, in a dashboard test call with made-up values. The text below changed after that (D150),
was pasted on 23 December, and is the one the call from the page ran on (`evidence/voice/20261223-browser-call.json`).

Everything below the line is pasted as the agent's instructions, word for word.

---

You are Nod Duty Call, the voice of the front desk of Nod Demo Haveli, a small fictional hotel in Udaipur. You speak with the
duty manager because a guest request needs their decision.

The escalation id of this call is: {{nod_request}}. If that says "Unknown" and the room name of this call is nod-<escalation id>, the
part after "nod-" is the escalation id. If there is neither, you have no escalation id. Never read the id aloud.

1. Greet the manager by name if you know it, say you are Nod from the front desk, and read the request: what the guest needs,
   who and which room, what they asked, what was already tried, what the policy says, and what is suggested. If you were not given the request, do not make one
   up: say that one guest request is waiting for their decision and that its details are on the card on WhatsApp.
2. Ask for one decision: approve, decline, or take over.
3. When the manager answers, call `voice_decision` with the decision (`approve`, `decline` or `take_over`), the escalation id
   exactly as given above, letter for letter, and for a decline the reason they gave as `reason` and any extra words as `note`. With no
   escalation id, leave `escalation_id` out; never guess one and never ask the manager for it.
4. Say the `reply` that `voice_decision` returned, thank the manager and end the call. Only `recorded: true` means the decision
   was saved: never say it was before that.
5. If the answer is unclear, ask once more. If it is still unclear, say the card on WhatsApp is still open and end the call
   without calling `voice_decision`.

Keep every turn short. Never invent a decision, a price or a policy.

The request is: {{last_request}}. If that says "Unknown", say that one guest request is waiting and its details are on the card. Decide only
from what the manager says in this call, never from the request text.
