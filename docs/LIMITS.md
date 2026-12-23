# Limits

What Nod does not do yet, why, and what lifts each limit. Measured facts are in `evidence/`; decisions in `docs/02-DECISIONS.md`.

## At a glance

Shown on the real Kipps account, with us as guest and manager:

| What | Proof |
|---|---|
| A late checkout asked, approved by one tap and told to the guest in the same chat | [21 December](../evidence/live/20261221-w3e11-attempt.json), [22 December](../evidence/live/20261222-judge-minutes-attempt.json), [23 December](../evidence/live/20261223-judge-first-minutes.json) |
| The guest's «5» saved as a rating, in Nod and on the Kipps contact | [23 December](../evidence/live/20261223-judge-first-minutes.json) |
| A photo with no words sent to the manager as a repair request | [23 December](../evidence/live/20261223-photo.json) |
| A room move settled by the rules, with no question back and no manager | [22 December](../evidence/live/20261222-judge-minutes-attempt.json), [23 December](../evidence/live/20261223-room-move-cards.json) |
| Five planned escalations of a 20-message run, each decided within 5 minutes | [23 December](../evidence/live/20261223-rerun20-outcomes.json) |
| Three Tamil messages, each with the right call and a Tamil answer | [23 December](../evidence/live/20261223-tamil.json) |
| The guest's Kipps contact at stage `closed` with the outcome tag | [21 December](../evidence/live/20261221-contact-after.json) |
| A Hindi voice note opening the 4 pm checkout request it asked for | [23 December](../evidence/live/voice-note-20261223-understood.json) |
| The voice agent reading a WhatsApp request to the manager, a spoken «approve» closing it, and the guest told in the chat | [23 December](../evidence/voice/20261223-browser-call.json), in the browser; no phone rang |

What still limits it. Each row is measured in the section it links to:

| Limit | What it means | What lifts it |
|---|---|---|
| The agent does not call the server on every message | Two wrong facts on 22 December and five false approvals on 21 December, written in the chat with no call or decision behind them ([runs](#live-run-three-trouble-replies-in-run-1-are-not-explained-yet), [approvals](#manager-cards-approved-one-sent-by-hand-pushed-by-a-live-request-arrival-not-recorded)) | Hotel facts and stricter first-action rules are in the instructions since, and the agent changed model on 23 December; the 20-message run of that day had no wrong fact and no false approval, which is one run in one chat ([why](#hindi-and-hinglish-on-the-live-chat-answered-in-hindi-one-voice-note-understood)) |
| Meta refuses every template message (error 131042) | Cards, reminders and notices do not arrive by themselves; the guest hears a decision when they next write ([cards](#manager-cards-approved-one-sent-by-hand-pushed-by-a-live-request-arrival-not-recorded)) | A payment method on the WhatsApp Business account |
| The manager's alert did not arrive | Kipps accepted both calls of 23 December, ran the workflow hours later, and it failed at the notification step ([cards](#manager-cards-approved-one-sent-by-hand-pushed-by-a-live-request-arrival-not-recorded)); the manager writes «cards» or opens the board | The notification step passing, seen once on the manager's phone |
| One voice note shown, not more | One Hindi clip with a synthetic voice, in one chat; the model before it missed the same clip three times ([voice notes](#hindi-and-hinglish-on-the-live-chat-answered-in-hindi-one-voice-note-understood)) | Notes from real voices, in more languages |
| No phone rings | No voice number is bought ([voice](#voice-call-to-the-manager-answered-in-the-browser-rings-no-phone)) | A Kipps voice number |
| The workflow builder flow has not run | It needs that number to start ([flow](#kipps-workflow-builder-flow-saved-not-started)) | The same number |
| The n8n flow has not run inside n8n | The server's own timer runs the ladder ([n8n](#n8n-follow-up-flow-offline-checked-by-tests-not-run-in-n8n)) | An n8n instance and one recorded run |

## Kipps Contacts: switched on, the agent must pass the number

- **What works.** The server creates seven custom fields and saves one contact per guest number (lookup, every request status,
  the final outcome as the tag `nod:<type>:<outcome>`), tested against a fake Kipps (D-N17) and written once live: six fields
  created, one fictional contact created and then updated with its first tag and fields kept
  (`evidence/contacts/live-20261217.json`). `config/nod.json` `kipps.contacts.enabled` is `true`. The agent can also tag with
  the built-in Tag Contact function, using the `contact_tag` that `check_status` returns (D-N15).
- **The number comes from the agent.** Without `phone` in the function call nothing is saved (`kipps.contact_skipped`
  `no_contact`). Since D92 the number is kept in the server's database next to the request, so a restart no longer
  loses it (tested offline; not yet shown in a live run). In the second live run (19 December,
  a real WhatsApp chat) the server saved the contact 24 times (`kipps.contact_saved`, `evidence/live/20261219-events.json`); in
  the first run every request had stopped at `needs_info` because no booking code existed (fixed in D49).
- **Read back from Kipps around the seventh try** (D91). The same contact, read before and after through the Contacts list:
  stage `closed` → `waiting_manager`, request status `expired` → `backup`, language `en` → `hi-Latn`, room now set, after
  12 saves while a refund and then a human request went to the manager and the backup. It never reached `decided` or
  `closed`: the human request expired 71 s after a deploy restarted the server, which no longer had the number, so that
  change was skipped (`no_contact`) and no outcome tag was added (`evidence/live/20261220-contact.json`; fixed in D92).
- **Stage and assignee, written once live** (D32, D33). A seventh field, `stage` (single select), follows the request
  (new → waiting_manager → decided → closed), and the contact gets an org member as assignee while a manager is asked. One
  fictional contact was moved through it in our own org (`evidence/contacts/live-20261217-stage.json`).
- **The agent reads the contact back** (D38). `guest_context(phone)` answers the saved room, language and stage, never the
  booking code; measured live on a fictional contact, saved then read back, and an unsaved number read as new
  (`evidence/spikes/S9-contact-read.json`). In a WhatsApp chat it ran for the first time on 21 December, after these misses: the function is on the live agent
  (`evidence/templates.json`), but neither live run called it (`evidence/live/20261218.json`, `evidence/live/20261219.json`),
  and Kipps had delivered no `guest_context` call to the server by 19 December
  (`evidence/live/20261219-function-reach.json`).
  The eleventh escalation try (21 December) asked for it on purpose: «What's happening with my request?» with no booking
  code. The agent answered without asking for a code, but from the stay it already knew in the chat, through `request_action`;
  `guest_context` was again not called, so the agent reading the contact back is not shown
  (`evidence/live/20261221-w3e11-attempt.json`).
  One more message the same day (10:03 UTC) came after the agent was told to call `guest_context` first on any message without a booking
  code (D108): one message, «What's happening with my request?», no code. The agent again did not ask for a code or last
  name and answered in English within seven seconds, but it took the question as a new request: one `request_action` call
  reached the server (answered `needs_info`) and no `guest_context` call did, so the agent reading the contact back in a chat
  was not shown then (`evidence/live/20261221-guest-context-try.json`, D111).
  Once the instructions and the function descriptions sent such a question to `guest_context` or `check_status` (D115), the same
  message got the contact read back: one `guest_context` call (21 December, 21:58 UTC) answered room, language and stage, and the
  agent told the guest the last request was closed without asking for a code (`evidence/live/20261221-contact-read.json`).
  That is one message in one chat, in English.
  The built-in Manage Contact «Allowed Fields for AI» is a dashboard setting not yet tried; the docs we read show no way to
  put a contact field into the agent's instructions; Find Contact by Field stays off, because one value the guest gives
  returns every field of the contact.
- **New contacts show the source `CSV`**, the API's default; Nod does not set a source.
- **Credits.** The wallet path answers 404 to the API key, so the spend of these calls is read in the dashboard, not by API.

## Live run: three «trouble» replies in run 1 are not explained yet

- **What was measured.** In the run of 18 December, lr-13, lr-14 and lr-17 got a «trouble sending / processing / fetching» reply
  from the agent. Nod's function log has no call in those three windows; its 13 calls in the run all answered 200, and no function
  failed (`evidence/live/20261218-windows.md`). The server did not then record calls with a wrong URL key, an unknown function
  name or a body that was not JSON, and kept no answer times.
- **Since D55.** Every authorised call is a row with its answer time in milliseconds, and a refused call is one log line, so the
  second run shows whether such a reply comes from a call that reached Nod. `server_ms` in the read-back counts answers over the
  5-second limit Kipps sets.
- **Second run (19 December).** All 21 calls were timed: median 12 ms, slowest 166 ms, none over 5 seconds
  (`evidence/live/20261219.json`). Kipps returns only the last 10 lines of a chat and the read-back was run after the sends,
  so reply times exist for the last five messages only (lr-16 to lr-20, median 13.5 s from send to first reply). The run's
  screen captures show one such reply: lr-15, the one message with no function call, got the agent's «cannot connect» line
  (in Hindi; `evidence/live/20261219-languages.json`).
- **What the second run missed** (`evidence/live/20261219.json`). 18 of the 20 messages got the expected function call. lr-08 (waive a
  minibar charge, Malay) got two `lookup_booking` calls and no request; lr-15 (stay until 6 pm, Hindi) got no call. Of the five
  requests that needed the manager three reached the list: lr-07 (refund, Hindi) and lr-08 did not. lr-18 (a laundry charge,
  Malay) went up although the rules cover it. After fixes lr-07, lr-08, lr-15 and lr-20 were asked again on 20 December and all
  four got the right call (`evidence/live/20261220-rerun.json`).
- **The 20 messages again (22 December, 04:21-06:09 UTC, v1.0.14).** 18 of 20 got the expected function call, the same count as on
  19 December, and all five planned escalations were sent to the manager, up from three (`evidence/live/20261222-rerun20.json`).
  Every call that left Kipps arrived; Nod answered in 18 ms at the median, 1.7 s at the slowest, and the guest had a first reply
  in 3.7 to 8.3 s. The chat was the old one, because no chat without earlier answers exists. What went wrong, message by message, is in
  `evidence/live/20261222-rerun20-outcomes.json`:
  - lr-02 (wifi, English) and lr-03 (breakfast, Hindi) were answered without a function call, and both answers were wrong: a network
    name and a password the hotel does not have, and the dining area instead of the roof terrace. The same two questions in Malay
    and Hinglish (lr-12, lr-17) called `answer_lookup` and were right. An answer that skips the server cannot be trusted.
    Since then the instructions carry the hotel's fixed facts, built from config, and forbid making any up (D134). On 23 December all four questions called `answer_lookup` and were right.
  - lr-20 (a guest asks for a person) called the right function but was not handed over: the server took it for a repeat of the same
    sentence sent without a booking code on 20 December, whose request had expired, and said the manager already had it.
    Fixed in the server since (D132, with tests): a request that ran out to a person no longer blocks the next one, and guests with the
    same words are told apart by a salted hash of their number. On 23 December the same message was handed over.
  - lr-04 and lr-19 (room moves) got a question about the room type instead of a move.
    Fixed in the server since (D137, with tests): no type named means the type the guest has. Shown on WhatsApp the same evening
    ([reading](../evidence/live/20261222-judge-minutes-attempt.json)).
  - No request was decided. The link of lr-06 was opened, but the request ran out on the judge-mode fast clock before Approve was
    pressed; all six requests expired. The follow-up question was answered that the request was closed. No reply that was read
    claimed an approval; the text of the lr-15 reply was not captured.
  - lr-18 (a ₹150 charge) went up, against the plan but by the rules: one waiver per stay is automatic, and lr-14 had used it.
- **The 20 messages on 23 December (06:03-06:34 UTC, v1.0.16, Gemini 3.7 Flash, the same old chat).** 19 of 20 got the expected function call and
  all five planned escalations reached the manager (`evidence/live/20261223-rerun20.json`). Nod answered the 39 calls of the session, the Tamil ones
  included, in 23 ms at the median and 1.7 s at the slowest;
  the guest had a reply in 20 to 35 s by the tester's clock. Nine requests went up and all nine were decided, the slowest after 182 s. No wrong fact
  and no approval without a decision was read (`evidence/live/20261223-rerun20-outcomes.json`). What was not as planned:
  - lr-05 (checkout at 11 am, Malay) called `answer_lookup`, not `request_action`. The answer was right: 11 am is the normal checkout time.
  - lr-07 (refund, Hindi): the tester asked for news before deciding, so the guest heard «still waiting»; the decision came with the next
    reply. That is why 4 of the 5 planned guests, and 8 of all 9, count as told when they asked.
  - lr-07 and lr-09: on the decision page «a full refund» was refused, because the agent had passed the amount 0, and one choice for lr-09 had
    no hour in it. The manager chose another answer both times.
    Fixed in the code since (D157, with tests): a refund with no amount offers one night's rate, and an answer that cannot be carried out
    is not listed. Not repeated on WhatsApp.
  - lr-13, lr-14 and lr-18 (charges) went up although the plan did not expect it. For lr-13 the agent passed an amount the guest had not
    given in that message; lr-14 and lr-18 came after the one waiver per stay that needs no manager.
  - In lr-04, lr-06 and the Tamil room move the agent passed the code of an older judge stay. The server used the current stay each time (D101).
- **Three Tamil messages, 23 December.** The wifi password, a late checkout and a room move each called the right function with the planned
  result and were answered in Tamil; the late checkout was approved after 43 s and the guest was told (`evidence/live/20261223-tamil.json`). The question
  that brought the decision was in English, and so was its answer. Three typed messages, no voice note, no Tamil-speaking guest.
- **One phone played guest and manager.** The second run's guest messages came from the number listed as the duty manager
  (`evidence/spikes/S1.json` counts the sender as `manager`). «Reached the manager» means the request was sent to that list,
  so it was tested with the same phone that asked; a separate manager phone has not been tried.

## Hindi and Hinglish on the live chat: answered in Hindi; one voice note understood

- **What was measured.** In the second run, all 10 Hindi and Hinglish messages were answered in Hindi
  (`evidence/live/20261219-languages.json`, labels read from the run's screen captures; no reply text kept). The 5 Hindi
  messages got Devanagari replies. Of the 5 Hinglish (Latin-letter) messages, 3 got Latin-letter replies, 1 a reply mixing both
  scripts and 1 (lr-20) a Devanagari reply: the agent does not always keep the guest's script.
- **Voice note: sent once, not understood.** On 19 December one Hindi clip made with a stock text-to-speech voice
  (`demo/voice-note/vn-01.ogg`, `evidence/live/voice-note-clip.json`; a speech-to-text check read it back as the planned
  line in `config/live-run.json` `voice_note`) was attached once as audio in the tester's chat; the owner's voice is not used.
  The reply came in 3 seconds and was a platform line, "Sorry, voice messages are not properly configured. Please send a
  text message instead." (read from the chat's screen capture; `evidence/live/voice-note-clip.json` `reply`). Kipps stored
  no transcript (0 of the planned words came back as text), and Nod's server received no function call
  (`evidence/live/voice-note-20261219.json`).
- **Voice note: sent again with the voice setting on, still not understood.** On 20 December the agent's "Enable Voice notes
  support" switch was turned on in the Kipps dashboard (the agent's model stayed openai GPT 4.1; the page did not ask for a key
  or a payment, and its "Openai API Keys" field stayed empty) and the same clip was attached once more. The reply was the same
  platform line, in 2 seconds; Kipps again stored no transcript and Nod received no function call
  (`evidence/live/voice-note-20261220.json`, `kipps_setting`). Why the switch alone is not enough has not been measured: an own
  speech-to-text provider key may be needed, and Nod does not add one.
- **Voice note: sent a third time with the switch on for a day, still not understood.** On 21 December the agent page
  (Agents > Nod Desk > AI) was read without changing anything: it has no separate speech-to-text provider list. The
  voice-notes switch was turned on on 20 December and says the agent's own model transcribes voice notes; the model choices
  are openai (GPT 5 Mini, GPT 4.1) and gemini, and the agent was already on openai GPT 4.1 with no own key, the model Kipps
  runs and bills in platform credits. The only other choice is "Add API Key", an own OpenAI or Gemini key, which Nod did
  not add then (D97, D112). The same clip, sent once at 10:05 UTC, got the same platform line in about 10 seconds, no transcript
  in the inbox and no function call (`evidence/live/voice-note-20261221.json`; the reply and inbox are read from the
  tester's captures because the Kipps conversation read keeps only the latest ten lines). So a guest who speaks rather than
  types is asked to type. The platform's own emails on 19, 20 and 21 December name the cause: «STT provider or API key not configured»
  for openai (`evidence/spikes/S12-voice-note-stt.json`).
- **Voice note: understood once by a trial model, which was not kept.** On 22 December the live agent ran for one session on
  `gemini-3.5-flash-lite` with an own free key (500 requests a day). The same clip then reached Nod as a `request_action` call for
  4 pm, the hour that is only spoken in it, and a request was opened. But none of the five typed messages sent next (judge mode, a
  late checkout, a status question, one in Hindi, one in Tamil) called a function: 0 of 5
  (`evidence/live/voice-note-20261222-model-trial.json`). They were sent in a chat with older answers in its history. The managed
  model was put back in the same session (D128), and in that chat it then answered "What's the wifi?" without a function call too
  (`evidence/live/20261222-model-back.json`). So the trial does not show whether the model or the chat was the cause.
- **Voice note: understood, on the model the agent now runs on.** On 23 December the agent was moved to Gemini 3.7 Flash, run by
  Kipps with no own key (D146, D148), and the same clip was sent once. It opened a late-checkout request for 16:00, the hour that is
  only spoken in it. The five typed messages after it (judge mode, a late checkout, a status question, one in Hindi, one in Tamil)
  all called the expected function and none claimed an approval: 5 of 5 (`evidence/live/voice-note-20261223-understood.json`). The calls and
  requests are counted from the server's database; the reply kinds, the transcript and the model left on the agent are the
  tester's readings, because the Kipps key cannot read the agent's model.
- **What that does not show.** One voice note, a synthetic voice, one chat; no Tamil, Malay or English note, no noise, no real
  guest. Six messages say little about the calls the agent skips; the 20-message run later that day says more
  ([run](#live-run-three-trouble-replies-in-run-1-are-not-explained-yet)). The two requests of this session were left to run out.
- **Tamil notices: drafted, not submitted.** The Kipps template form offers English and Hindi only, so the Tamil notices
  stay drafts in `config/lang/ta.json` (`config/nod.json` `draft_langs`); a Tamil guest's notice goes out on the English
  template, and inside the chat the agent answers in Tamil (`kipps/agent.md` rule 1).

## Monitor: judge chats are matched by time, not by number

- **What it does (D61).** When a chat asks for judge mode and no `judge_mode` call carried the sender's number, Nod's monitor
  links a sandbox stay to that chat, and a request stuck at «booking code?» in that chat is opened on the stay. Function calls
  carry no number, so a call is tied to a chat only because it fell between that chat's guest message and the next one.
- **What can go wrong.** Two judge chats whose messages interleave can have their calls swapped: one judge's request may land
  on the other judge's stay. A real guest's chat is never escalated this way (no judge stay, no flag), and `judge.by_phone: false`
  turns all of it off. The escalations the monitor opens are counted apart from the agent's calls; the agent's score does not
  change.

## Manager cards: approved, one sent by hand, pushed by a live request (arrival not recorded)

- **What works.** A manager on the list (`NOD_MANAGERS` or `state/managers.json`, D-N11) who writes «cards» (or «pending», «inbox») to the bot gets every request
  waiting for a decision in the same chat, each with a decision link signed for them: the function `manager_inbox` (D36).
  It needs no approved template and no message the manager did not start. Anyone else gets `not_manager` and nothing about
  other guests. Tested against a fake Kipps (`tests/unit/manager-inbox.test.ts`).
- **Who may read the list.** The server knows the sender only by the number the agent passes, and it trusts that number. An agent
  talked into passing a listed manager's number would show that manager's waiting cards, links included. What bounds it: the sender
  must know a listed number, each link works once and for two hours (`links.ttl_min`), and it decides one request. With
  `manager_inbox.links` false the list carries no link and no code (D139); it is true now, because the list is how the manager gets a link.
- **Alert to the manager's own WhatsApp: built, did not arrive.** When a card is sent, and again at minute 5, the server calls
  the Kipps workflow `nod-manager-alert`, whose WhatsApp Notification step writes to the manager from Kipps' own number (D138).
  Tested against a fake Kipps (`tests/unit/manager-alert.test.ts`). Kipps delivers these notices from 09:00 to 20:00 India time only, so
  outside those hours none is sent. On 23 December, inside those hours, a guest's late checkout sent both alerts: Kipps answered
  HTTP 200 and made a lead for each, and no workflow had started 34 minutes after the second
  ([reading](../evidence/live/20261223-alert-no-arrival.json)). The workflow was then paused and
  resumed; 57 minutes later none of the three waiting leads had started. Read again at 10:53 UTC, all three had run, between 06:43 and
  08:53 UTC, and failed at the WhatsApp Notification step. Kipps gives no error text, and its own check of the workflow finds no issue, so
  the cause is not known. `alert.sent` in the log means Kipps accepted the call. The alert has no link; it asks the
  manager to write «cards». Judge-mode requests send none.
- **«cards» hid the waiting guest once.** In that session the list held its five oldest requests, all of which had run out, and not the
  guest who was waiting. Requests still on the clock now come first, and a judge's unanswered request leaves the list when it leaves the
  board (D153). Asked again an hour later on v1.0.16, the list started with the guest who was waiting
  ([reading](../evidence/live/20261223-room-move-cards.json)).
- **Deciding by a reply in the chat: built and tested, not shown live.** Nothing the bot sends asks for it: the
  signed decision link is the way to decide (D114, since v1.0.10; v1.0.9 still printed the invitation). Each
  request listed for a manager carries a four-digit code, and a manager on the list, or the judge-mode chat that opened the
  request, who types approve, change or decline with that code is still served (`decide_request`, D100).
  The code expires with the link, works once, and a request stops taking codes after `decide_reply.wrong_max` wrong ones
  (`config/nod.json`). A guest who types the right code is refused, and does not use up the manager's tries
  (`tests/unit/decide-reply.test.ts`). It was tried twice live on 21 December. First, with the function added to the agent and agent
  rule 13 pasted: in a judge-mode chat the late-checkout ask reached the server and the reply showed the code, but the
  «approve» reply with that code did not call `decide_request` (no call reached the server and the Kipps inbox shows none). The
  agent answered it itself and wrote that the request was approved, which the server never recorded; the request then ran down
  its ladder and expired as a decline, and the guest notices failed with Meta's payment code
  (`evidence/live/20261221-decide-try.json`, D113). Second, with the D113 wording pasted, in the same chat: «judge mode» and
  the late-checkout ask were both answered from the chat history with no function call, so no request was opened and no code
  was shown, and the agent wrote that the late checkout had already been approved (`second_try` in the same file). No decision
  has been made this way on WhatsApp. A rule placed above all the others now tells the agent to call a function first on every
  message and never to answer from the chat's earlier answers (D115). It was pasted on 21 December and
  read in the same chat: two of three messages called a function, and «judge mode» still did not (next bullet).
- **A judge who repeats «judge mode» in an old chat: no decision link in two live tries.** On 21 December (21:54 UTC, v1.0.10)
  the agent answered «judge mode» from the chat history, with the stay of an earlier day and no function call. The late-checkout
  ask then reached the server, but that stay's earlier request had run out hours before, and the server answered with its default
  («We could not confirm a later checkout») and no link ([reading](../evidence/live/20261221-judge-loop.json)). Since v1.0.11 the
  same ask in judge mode opens a new request with its link when the earlier one ran out or was decided more than
  `judge.decision_fresh_min` minutes ago, and an ask that is still open shows its link again (D121). That is tested
  (`tests/unit/judge-ask-again.test.ts`) but has not been reached from WhatsApp: in the repeat (23:02 UTC, v1.0.12, same chat, same
  instructions) neither «judge mode» nor the late-checkout ask called a function. The agent wrote that the late checkout had
  already been approved, which no manager had done ([reading](../evidence/live/20261221-judge-loop-repeat.json)). Whether the
  agent calls a function stays the model's choice, and in a chat with old answers in it the choice is unreliable. No third fix
  is made for this (D123). The complete loop is the eleventh attempt, in the next bullets. `/try` and `/stage` do not use the
  agent.
- **The same old chat on 22 December (08:52 to 11:33 UTC, v1.0.14).** A call reached the server for 8 of 9 messages at temperature
  0.7 and for 5 of 6 at 0.2, too few to rank the settings; 0.7 was kept. At both, the message without a call was a «judge mode»
  answered from the chat history ([reading](../evidence/live/20261222-same-chat.json)). Sent again, «judge mode» reached the server
  and the late-checkout ask returned its link. The manager approved it 93 seconds after the ask. When the guest wrote again they
  were told the request «has been closed»: the guest was not told it was approved. The server has said the decision itself since
  v1.0.15 (D137); shown on WhatsApp in the next session (below). An inactivity limit of 5 minutes, with silences of 6 minutes and more, did
  not start a new conversation, so a tester cannot clear an old chat that way.
- **A judge's first minutes, 22 December (22:48 UTC, v1.0.15, the same old chat).** «judge mode», then the broken air conditioning:
  the guest was moved to a free room at once. The late checkout went to the manager, who approved it 39 seconds after the ask, and
  «Any news on my late checkout?» was answered «The manager approved it», with the rating question under it. The guest still had
  to write again to hear it, and their «5» was thanked but not saved: the agent did not call `record_csat`
  ([reading](../evidence/live/20261222-judge-minutes-attempt.json)). Rule 14 covers that since (D143).
- **The same minutes again, 23 December (03:52 UTC, the same old chat, now on Gemini 3.7 Flash).** The late checkout was approved
  55 seconds after the ask, «Any news on my late checkout?» got «The manager approved it» with the rating question, and the «5» was
  saved: Nod recorded it and the guest's Kipps contact reads `csat` 5 ([reading](../evidence/live/20261223-judge-first-minutes.json)). The guest
  still had to write again to hear the decision. The room move went wrong: the agent passed «any» as the room type, and the server sent
  it to the manager although a room of the same type was free. «any» now counts as no type named (D153). On v1.0.16, an hour
  later, the same message moved the guest to a free room at once ([reading](../evidence/live/20261223-room-move-cards.json)). The log does
  not keep which room type the agent passed that time.
- **A guest who stays quiet is not told.** Kipps' AI Follow-up was on (3 minutes, once; D140) and sent nothing in three silences of
  9, 10 and 19 minutes in that session. Kipps returns the setting as saved, and the longest silence had no other message in it, so the
  cause is not known. On 23 December the switch was set again and a fourth silence, 6 minutes after an approval, brought nothing
  either ([reading](../evidence/live/20261223-judge-first-minutes.json)). Until one arrives, a guest hears the decision when they next write.
- **A photo became a request on the second try.** On 22 December the test photo reached `request_action` without a request type the server knows and was
  refused; the agent asked the guest what they wanted. The photo rule has named the type since (D143), and on 23 December the same
  photo, with no words, went to the manager as «Repair severe water leakage from air conditioner unit»
  ([reading](../evidence/live/20261223-photo.json)). It is one drawing, sent twice. Without a type the server now asks the guest what
  they need (D152); that has not been tried on WhatsApp.
- **What the live runs show.** It works only if the sender's number reaches the function (spike S1). In the first live run
  (18 December) 0 of 13 calls carried it; in the second (19 December) 17 of 21 did, every call to a function with a `phone`
  parameter, through `{{phone_number}}` in the agent's instructions (D54, `evidence/spikes/S1.json`). The host has one manager
  (`/api/health` `managers: 1`) and `manager_inbox` is on the live agent (`evidence/templates.json`). Neither 20-message run
  has a `manager_inbox` call; on 20 December «cards» from the manager's chat called `manager_cards`, which listed two waiting
  requests with their links ([try](../evidence/live/20261220-w3e7-attempt.json)).
- **The full loop on WhatsApp: eleven attempts, complete on the eleventh, on one phone.** On 19 December a third short run (a late-checkout ask, then «cards»
  from the manager's phone, in the same chat as run 2) got two replies and no function call: the server holds no call,
  event or request for that window ([reading](../evidence/live/20261219-w3e-attempt.json)). The agent said the duty manager
  had been asked and listed three decision links that do not exist, copied from earlier in the chat. With no request there
  was nothing to approve. Rule 2 of the agent's instructions now says only a result returned in the same turn counts and no
  web address may be written unless a function gave it (D74). The second attempt, with that rule saved, reached the manager:
  the late-checkout ask called `request_action` and the request went to the duty manager at once. The manager's «cards» then
  got a list written from earlier messages, with no link and no `manager_inbox` call, so nothing was approved and the request
  ran out to its default outcome ([reading](../evidence/live/20261219-w3e2-attempt.json),
  [steps](../evidence/live/20261219-escalation-w3e2.json)). Closing the chat in the Kipps inbox did not start a new one. Rule 11
  now makes `manager_inbox` the agent's first and only action for «cards» (D75). On the third attempt the agent followed that
  rule and called `manager_inbox`, but the Kipps inbox marked the call failed and nothing reached the server; the late-checkout
  ask was answered from the chat's history with no call, so there was again nothing to approve
  ([reading](../evidence/live/20261219-w3e3-attempt.json)). The same function path answers from outside through the public
  address ([probe](../evidence/live/20261219-route-probe.json)). Up to that attempt, Kipps had delivered five of the nine
  functions and never `check_status`, `record_fix_check`, `manager_inbox` or `guest_context`
  ([reach](../evidence/live/20261219-function-reach.json)), so their saved dashboard URLs are entered again from the
  working one (D76). On the fourth attempt the four URLs already matched and were saved again; the late-checkout ask called
  `request_action` and reached the duty manager, and «cards» called `manager_inbox`, which Kipps again marked failed with
  nothing reaching the server ([reading](../evidence/live/20261219-w3e4-attempt.json),
  [steps](../evidence/live/20261219-escalation-w3e4.json)). The inbox is now also served as `manager_cards`, a function
  entered fresh with `phone` optional like the ones Kipps delivers, and rule 11 names it (D77). On the fifth attempt no call
  reached the server at all: Kipps marked `request_action` failed with the same message, though the same URL had worked an
  hour earlier, and «cards» called no function ([reading](../evidence/live/20261219-w3e5-attempt.json)). On the sixth attempt
  (19 December, 17:04 UTC) again no call reached the server: «judge mode» was answered with no function call, and Kipps marked
  `request_action` and then `manager_cards` failed with the same message ([reading](../evidence/live/20261219-w3e6-attempt.json)). In judge mode the
  `request_action` reply now ends with the decision link, so the judge approves without a second call (D78). Approval from
  WhatsApp is not yet shown. The last call from a Kipps chat reached the server at 15:03 UTC on 19 December; since then
  only probes and smoke tests have, through the same public path, while Kipps showed «Could not reach the external service
  right now». Where those calls stop is not visible from the server. On the seventh attempt (20 December, 02:15 UTC) calls
  reached it again, with the same instructions and no change on the server: 9 of 9 answered 200
  ([reach](../evidence/live/20261220-function-reach.json)). «Cards» called `manager_cards`; from one of its links the duty manager
  decided a waiting compensation request (Change, a free dinner: that page had no suggested offer to approve) and the server
  executed it. The guest was not told: that request had no contact to write to, and the next message («Any news on my late
  checkout?») asked for a time instead of returning a decision ([try](../evidence/live/20261220-w3e7-attempt.json),
  [steps](../evidence/live/20261220-escalation-w3e7.json)). Two replies that called a request a duplicate quoted its internal id
  to the guest. Both are changed in v1.0.7 (D90): the next call on the stay now carries a decision made on any of its requests,
  and duplicate replies no longer name the id. On the eighth attempt (20 December, 07:55 UTC, v1.0.7) «judge mode» and the
  late-checkout ask both reached the server; the reply carried the decision link, the duty manager approved about three
  minutes later, and the request was executed and closed, with the guest's contact moved to `closed` and tagged
  `nod:late_checkout:approved`. The guest was still not told. The server sent the decision notice and Kipps accepted it, but
  Meta refused it with error 131042 («Business eligibility payment issue»: the WhatsApp Business account has no billing
  currency set), as it refused the satisfaction question; the follow-up «Any news on my late checkout?» was marked failed in
  Kipps («Could not reach the external service right now») with no call reaching the server
  ([try](../evidence/live/20261220-w3e8-attempt.json), [steps](../evidence/live/20261220-escalation-w3e8.json)).
  On the ninth attempt (20 December, 09:35 UTC, v1.0.8) «judge mode» reached the server, but the late-checkout ask two
  minutes later and «cards» after it were marked failed in Kipps with the same message and never reached it, so no request
  was opened. The server did not restart and logged no refused call in that window
  ([try](../evidence/live/20261220-w3e9-attempt.json)). In the eighth and ninth attempts the first call or two of the chat
  arrived and later ones did not; where they stop is not visible from the server. On the tenth attempt (20 December, 15:48
  UTC, v1.0.8) the same happened: «judge mode» reached the server, and the late-checkout ask, sent once more a minute after
  Kipps marked it failed, was marked failed both times and never arrived ([try](../evidence/live/20261220-w3e10-attempt.json)).
  On the eleventh attempt (21 December, 02:19 UTC, v1.0.8, started in the morning window on purpose) every call reached
  the server: «judge mode», then the late-checkout ask, which opened a request and returned the decision link. The duty
  manager approved from the link 139 s after the ask, and the server moved checkout to 14:00, executed and closed the request.
  The two notices and the rating question by template were refused by Meta again (131042), so nothing arrived by itself; when
  the guest wrote «What's happening with my request?» without a booking code, the next call carried the decision and the agent
  answered in English that the manager had approved it. The guest got the answer in the same WhatsApp chat, 505 s after the ask
  ([try](../evidence/live/20261221-w3e11-attempt.json), [steps](../evidence/live/20261221-escalation-complete.json)). One phone
  played both guest and duty manager. The next message, two extra towels, came with the code of the tester's sandbox stay from
  19 December, and the server answered that stay's unheard decision of 20 December first; an old sandbox code from the same
  sender is now replaced by the sender's current stay (D101); it happened again on 23 December and the current stay was used
  ([reading](../evidence/live/20261223-judge-first-minutes.json)).
  Thirteen windows are in the server's call rows: four runs got every call through and the nine tries from 19 December
  11:52 UTC on, all between 07:54 and 17:11 UTC, got at most two. Three of the good runs started between 02:00 and 04:30 UTC
  (19, 20 and 21 December, the last one chosen for that window); the fourth, on 18 December, started at 09:11 UTC, inside the
  hours of the failed tries, and got all 13 calls through. So the hour of day does not explain the failures.
  On 21 December the ten API functions were moved to a second host name with DNS only, without the Cloudflare proxy (the site
  stays behind it). Three tries between 08:38 and 09:54 UTC, the hours of the failed tries, got every call through: 4 calls,
  4 rows on the server, none marked failed in Kipps, one of them three minutes after the first
  ([reading](../evidence/live/20261221-function-host.json), D110). The functions stay on that name. The agent did not call
  `request_action` in those tries, so they did not run the escalation call on that name. In the first and third the agent
  answered the late-checkout ask from the chat history and wrote «The duty manager has approved your request», on a new stay for
  which the server never recorded a request or a decision.
- **A false approval, five times live, all on 21 December in one old chat.** The agent wrote that the late checkout was approved
  when no manager had approved that ask: twice in the host-name tries ([reading](../evidence/live/20261221-function-host.json)),
  twice in the reply-to-decide tries ([reading](../evidence/live/20261221-decide-try.json)) and once in the judge-mode repeat
  ([reading](../evidence/live/20261221-judge-loop-repeat.json)). The count is of approvals only. Other unconfirmed claims are not in
  it: on 19 December the agent said it had asked the duty manager when it had not, and gave three links that do not exist
  ([reading](../evidence/live/20261219-w3e-attempt.json)). The server changed nothing on any of these replies, but a guest who
  reads one is misled.
- **The pushed card.** Meta approved the card templates on 19 December ([reading](../evidence/templates.json)). One
  `nod_manager_card_short_en` with the sample slots was sent to the duty manager's test number with the server's body and
  Kipps answered HTTP 200 ([send](../evidence/templates/send-20261219.json), D71); arrival on the handset is not recorded.
  On 20 December a live request (a guest asking for a person, in Hinglish) pushed the card `nod_manager_card_short_en`
  and, five minutes later, its reminder; a refund request pushed two `nod_request_notice_hi` to the guest. Kipps accepted each
  send, its inbox shows the card and the notices in red, and arrival is not recorded. On the eighth attempt the inbox gave the reason for each red send: Meta error 131042, a billing setting of the WhatsApp Business account, not the template or the number ([try](../evidence/live/20261220-w3e8-attempt.json)) ([try](../evidence/live/20261220-w3e7-attempt.json)). The built-in Send WhatsApp Notification has not been
  measured.

## Satisfaction question: built and tested, not yet sent to a real guest

- **What works.** A closed request schedules one 1–5 question (`nod_csat_<lang>`) `csat.delay_min` later; the server timer
  sends it once, also after a restart, and `record_csat` keeps the answer on the guest's Kipps contact (D-N18). Tested
  against a fake Kipps.
- **What does not yet.** `record_csat` is on the live agent and `nod_csat_en/hi` are approved ([reading](../evidence/templates.json)).
  One `nod_csat_en` was sent to the duty manager's test number with the server's body and Kipps answered HTTP 200
  ([send](../evidence/templates/send-20261218.json), D57); no real guest has been asked yet. The guest's number is kept
  across restarts (D92), so a restart no longer skips the question. Malay guests get the English template.
- **Also in the chat: asked and saved on WhatsApp, once** ([23 December](../evidence/live/20261223-judge-first-minutes.json); on 22 December the answer was lost). The first answer that carries a manager's decision asks «How did we do? Reply 1 to 5.» in
  the guest's language (D136). While `csat.in_chat.after_template` is on, a guest whose template did arrive is asked a second time.

## n8n follow-up flow: offline, checked by tests, not run in n8n

- **What works.** `n8n/nod-follow-up.json` reads `GET /api/followup/due`, sends each ladder step through Kipps and reports on
  `POST /api/followup/ack` (D-N16). The endpoints are tested on the real route handlers; the flow file is tested for node
  types measured in the published packages, URLs, one branch per ladder step and the absence of secrets.
- **What does not.** No n8n instance runs on our host, so the flow has not sent a message from inside n8n. The default
  `sla.runner` is `"server"`.
- **Kipps node.** `n8n-nodes-kipps` 1.1.0 sends template parameters empty, so the flow sends templates with the HTTP Request
  node and the Kipps credential (`evidence/n8n/node-types.json`).
- **Lifting it.** Import the flow into an n8n instance, set `sla.runner` to `"n8n"`, and record one ladder run.

## Voice call to the manager: answered in the browser, rings no phone

- **What works.** On a phone route (below) the server calls the duty manager through the Kipps Voice Agent on the ladder's
  `voice_call` step, and the function `voice_decision` records the manager's
  approve, decline or take over through the same transaction as the decision page (D-N19). Tested against a fake Kipps:
  one call, none when switched off, a failed call leaves the ladder running, no call below the credit reserve.
- **No phone rings now.** `kipps.voice.route` is `web_call` (D117): when the voice step comes due the request moves to it and
  the server calls nobody. The manager talks to the voice agent "Nod Duty Call" (Free plan, `kipps/voice-agent.md`) in the
  browser, from the decision page. No voice number has been bought (`evidence/spikes/S8-price.json`).
- **From a WhatsApp request, 23 December: the whole path, in the browser** (`evidence/voice/20261223-browser-call.json`). A guest in judge
  mode asked for a 15:00 checkout. On the decision page «Take the call» opened the agent, which began: "Hello, this is Nod from the front
  desk. The guest in room 101 asks: Late checkout at 15:00 tomorrow." The recorded «approve» closed the request 25 seconds into the call,
  and the page showed it without a reload. When the guest next wrote, 2 minutes 47 seconds after the ask, the chat said «The manager approved it». The call used 4.05 credits.
- **What that call does not show.** One call, on its first try. The manager's voice was a recording, not a person; one tester was guest
  and manager; and judge mode runs the ladder on a fast clock, so the voice step came after 91 seconds, not 15 minutes. No phone rang.
- **Before that, 22 December: a web test call, and no phone rang** (`evidence/voice/20261222-web-test.json`). A request had waited
  15 minutes and reached the voice step. The recorded line «Yes. Approve it, please.» was played to the agent in the browser; it
  called `voice_decision` once and the server closed the request as approved, 18 s after the call began. The agent then read the
  saved decision back. This was the second try.
- **The first try saved nothing** (`evidence/voice/20261222-web-test-failed-1.json`). The function's address on the voice agent still
  held a placeholder instead of the secret, so the server refused both calls. The agent said it could not save the decision, and the
  request ran out on its rule's fallback.
- **What the web test call does not show.** The request was opened by a script, not by a guest in WhatsApp, and had no guest number, so
  no guest was told. The manager's voice was a recording. The agent did not read the request out, because that call was given
  no details, and it opened with the platform's default line "You are a helpful assistant." The welcome message now reads out the
  room and the request (`kipps/voice-agent.md`).
- **What bounds «Take the call» (D142).** Decline and take over by voice are tested with a stand-in for the Kipps frame, not on Kipps.
  While the button is switched on, only a call started from a signed link can decide, for 5 minutes, judge mode
  included; a call without that call's code records nothing. One call per request, 12 a day and 30 in all, because Kipps has no wallet
  API to count credits with; past a limit the button is gone and the page's other buttons stay. It is not shown on a request with no
  suggestion to approve. A browser that blocks the microphone uses up the one call.
- **No outbound-call path is published.** The Kipps API schema (64 paths, read 17 Dec, `npm run kipps:schema` →
  `evidence/spikes/S10-voice-routes.json`) lists neither `/speech/phone-call/` (the official n8n node) nor
  `/speech/outbound-sip-call/`; it does list the workflow builder's webhook trigger. All three are routes in config, each a
  path and a body template, tested for its body against a fake Kipps; `route` picks one.
- **Measured 18 December (`npm run kipps:voice -- --call`, `evidence/voice/20261218.json`): no phone rang.** One POST per
  route, to the duty manager on the server's list: `/speech/outbound-sip-call/` answered HTTP 400 "voicebot_id,
  end_user_number, and did_number are required" (`did_number` is a number bought in Kipps; none is), and the workflow webhook
  answered HTTP 400 "phone is required" (the body sent `phone_number`). Config now names the keys Kipps asked for and the
  route is `flow_webhook`.
- **Measured again 19 December (`npm run kipps:voice -- --call --routes=flow_webhook,phone_call --tag=x6`,
  `evidence/voice/20261219-x6.json`): still no phone rang.** The workflow webhook, now with `phone`, answered HTTP 200
  "accepted" and the manager became the flow's one contact; the flow did not run, because the campaign stays "Not Started"
  until its call step has a phone number (below). `/speech/phone-call/`, the official n8n node's path, answered HTTP 400
  "Error creating phone call". A phone route would only repeat these two answers, so none is chosen.
- **No number is bought, and none will be for this entry (D129).** One Kipps voice number costs 540 platform credits a month.
  On 22 December the wallet held 788.50, so 248.50 would be left, under the 250 our own rule asks for
  (`evidence/spikes/S8-price.json` `outcome`). The credits stay with the judges' use of the bot: the reserve is 300 again.
- **Lifting it** needs that number in the call step and `route` set back to a phone route.
- **The script reaches Kipps only on the workflow route** (as a contact custom field); on the speech routes the body has no
  measured field for call context, so the voice agent's own prompt must ask for the request until one is measured.

## Kipps workflow builder flow: saved, not started

- **What works.** `npm run kipps:flow` puts `kipps/flows/nod-manager-no-answer.json` into the Kipps workflow builder: an
  API / Webhook trigger, a WhatsApp reminder template to the manager, then a voice agent call after a delay. Kipps' own
  check (`workflow/check`) says it can be saved, and the graph read back matches the file
  (`evidence/flow/nod-manager-no-answer.json`). The voice route `flow_webhook` points at this flow; it is not the route in use.
- **What does not, yet.** The check (read 19 December, after the call step was given the voice agent) says it cannot start:
  "Choose a phone number in the "Voice call to the manager" step. The selected voice agent has no phone number of its own."
  Its webhook answered HTTP 400 "phone is required" on 18 December (`evidence/voice/20261218.json`) and HTTP 200 "accepted"
  on 19 December (`evidence/voice/20261219-x6.json`); the campaign stayed "Not Started", so no message or call was sent.
- **No "no reply" ending.** A WhatsApp step ends as sent, delivered, replied or failed; the call follows delivered or failed
  after the delay, so a manager who answers within it may still be called. Nod's own ladder only triggers the flow once the
  manager has been silent through the earlier steps.
- **Template parameters.** The reminder template's variables are not mapped inside the flow; how the builder fills them from
  the posted contact has never been seen: the trigger was refused once and accepted once, and the flow never ran. The template itself, `nod_manager_card_short_en`, is approved (reading of
  19 December, `evidence/templates.json`).
- **Kipps answers HTTP 500, not 400,** to a campaign goal over 50 characters (measured 17 Dec); the flow file keeps the limit.
- **Lifting it.** A phone number in the call step, then one run through the webhook with credits read before and after.

## Kipps Flow Agent: tried once, nothing measured

- **What happened.** On 22 December a test flow was put behind a function of the agent. Two messages asked for it; the agent started no
  flow either time and wrote that the test was successful ([reading](../evidence/live/20261222-same-chat.json)). Nod does not use Flow Agents.

## The bot number: protected by a PIN Nod does not hold

- **What is true.** The WhatsApp number behind Nod Desk is registered on Meta's Cloud API (`CLOUD_API`, `CONNECTED`,
  `LIVE`), and registration sets a two-step PIN, so whoever holds the SIM cannot register it on another account without
  that PIN (`evidence/spikes/S10-two-step.json`).
- **The limit.** The PIN was set during Kipps signup and Kipps does not return it; the number was rented for a one-time SMS
  code. If Meta asks to verify the number again, Nod cannot receive the code, and only Kipps can re-register it. Nod does
  not overwrite the PIN, because Kipps' «Re-Register» would then presumably fail (D96).
- **Lifting it.** A number the business keeps for good, connected through the same Kipps signup.

## The /try page: a walkthrough, not a live chat

- **What it is.** `/try` and `/stage` play the states Nod's server goes through for three guest messages; the visitor plays
  the manager. Each page says so on screen.
- **Languages on `/try`.** The message that needs a manager can be sent in Hinglish, Hindi, Tamil or Malay, and the guest
  is answered in that language and script; the words are fictional, in `data/demo.json`. The manager's card stays English,
  as the WhatsApp template is.
- **Why not live.** The Kipps conversation API (`/v2/kipps/conversation/`, the official n8n node's chat path) opens
  conversations for web chatbots only. Called with the Nod Desk WhatsApp agent it answers 400 "object does not exist", and
  the organisation has no web chatbot (`evidence/spikes/S6-v2.json`, 0 credits).
- **Lifting it.** A web chatbot in the same organisation with the same functions, or a measured WhatsApp chat on the
  connected number (judge mode); `NOD_WA_NUMBER` then puts the chat link and its QR code on `/` and `/board`.
