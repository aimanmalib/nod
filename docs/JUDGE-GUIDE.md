# Judge guide

Where each judging criterion is answered, what to open, and how to check it yourself. Everything here works without an
account, a key or a phone number. The hotel, its guests and their bookings are fictional.

## Five minutes

| Minute | Do this | What you should see |
|---|---|---|
| 1 | Open [nod.sasateguh.com/stage](https://nod.sasateguh.com/stage), story «Manager says yes», press **Play** | A Hinglish guest asks to stay until 15:00; past 12:00 the rules need the manager; the manager's card appears; one tap; the guest is told in Hinglish; the board counts it |
| 2 | Same page, story «Rules cover it» | «AC kharab hai, room badal do» is settled by the hotel's rules: the guest is moved to room 104, and the manager's phone stays quiet |
| 3 | Same page, story «Nobody answers» | A Malay guest asks for a refund; the manager is reminded, the backup is paged, and the guest is told the request stays open until office hours, the fallback the refund rule names |
| 4 | Open [/try](https://nod.sasateguh.com/try) and play the manager | You approve or decline; the reply the guest gets changes with your decision |
| 5 | Open [/settings](https://nod.sasateguh.com/settings) | The rules, ladder minutes and texts that drive all of the above, read from `config/` |

## On WhatsApp, as guest and manager

The bot number is in the [README](../README.md#judges-quick-start), step 3. Send these in one chat. The last column is what happened in my own
session on 23 December (UTC; [reading](../evidence/live/20261223-judge-first-minutes.json)).

| Send or do | What happened on 23 December |
|---|---|
| «judge mode» | A fictional stay and the messages to try |
| «AC kharab hai, room badal do» | Sent to the manager by mistake: the agent passed «any» as the room type. Fixed since (D153): an hour later the guest was moved to a free room at once ([reading](../evidence/live/20261223-room-move-cards.json)) |
| «Can I check out at 15:00 tomorrow?» | Sent to the manager; the decision link came in the reply |
| Open the link, press Approve | Approved 55 seconds after the ask |
| Or, on that page, press «Take the call», allow the microphone and say approve | In a later session: the voice agent read out the room and the request, and a recorded «approve» closed it 25 seconds into the call ([reading](../evidence/voice/20261223-browser-call.json)) |
| «Any news on my late checkout?» | «The manager approved it», with a question asking for a rating from 1 to 5 |
| «5» | Saved as the rating, on the Kipps contact too |
| A photo of a leaking air conditioner, no words | Sent to the manager as a repair request ([reading](../evidence/live/20261223-photo.json)) |

Press Approve within ten minutes: after that the request closes by its rule. The guest hears the decision when they write
again. In a chat that already holds old answers the agent sometimes replies from them without calling the server; what went wrong
in my sessions is in [LIMITS.md](LIMITS.md).

## The live desk

[/board](https://nod.sasateguh.com/board) is the live desk itself: anything sent to the server's functions (judge mode on
WhatsApp, the e2e tests) appears there within 3 s (`evidence/board.json`).

The other pages replay the states the server goes through. They are a labelled walkthrough, not a live chat; see
[LIMITS.md](LIMITS.md) for what is live.

## Pages and endpoints

| Page | What it shows |
|---|---|
| `/` | The problem, save / action / follow-up, the suite results, the state of every Kipps part |
| `/try` | Send a guest message, then play the manager |
| `/stage` | Guest, manager and front desk board on one screen |
| `/board` | The live desk: waiting requests with their countdown, decisions, settled requests, the event log |
| `/settings` | The hotel's rules and the desk's settings, read-only |
| `GET /api/board` | What `/board` shows, as JSON (no names, numbers or chat text) |
| `/api/health` | Whether the desk can read its data and whether Kipps is configured |
| `POST /api/kipps/<secret>/<function>` | The agent's functions |
| `GET /api/followup/due`, `POST /api/followup/ack` | The follow-up ladder for the n8n flow (admin token) |

## The criteria, and where to look

| Criterion | Where Nod answers it | Files |
|---|---|---|
| Problem clarity | One problem: a guest request that needs one yes from a person who is not there. README «The problem». | `README.md` |
| Workflow depth and logic | Ten request types, each with required fields, an automatic rule, offers and a fallback; a state machine with deadlines in SQLite; a follow-up ladder; a satisfaction question after close and a «working now?» check after a fix; a No or a low rating reopens the request. | `config/escalation.json`, `src/policy/`, `src/escalation/`, `src/csat/` |
| WhatsApp-native experience | The guest never opens anything but the chat, and is answered in their language (English, Hindi, Hinglish, Malay, Tamil). The manager is asked by a WhatsApp card and decides with one tap on the signed web page it links to; Meta does not deliver the pushed card yet ([LIMITS.md](LIMITS.md)), so in judge mode the link comes in the chat. | `kipps/agent.md`, `kipps/templates/`, `config/lang/` |
| Technical feasibility | One container, SQLite, no language model on the server; the Kipps agent applied; Contacts written live; 47 offline scenarios pass. | `evidence/kipps-apply/README.md`, `evidence/contacts/`, `evidence/suite/` |
| Escalation design | Escalate on rules, not on mood: safety words and «I want a person» go to a human at once; everything else only when the rules cannot decide. The card says what was asked, what was tried, the rule and a suggestion. No one waits in silence: a guest who is handed over gets a person, and in judge mode, where no person is on duty, the agent says so and keeps answering. | `src/escalation/brief.ts`, `src/escalation/card.ts`, `config/nod.json` `sla` |
| Voice (bonus) | On the follow-up ladder an unanswered request moves to a voice step, where the manager's spoken decision to the Kipps Voice Agent is recorded by `voice_decision`. Shown on 23 December from a WhatsApp request: «Take the call» on the decision page opened the agent in the browser, it read the request out, a recorded «approve» closed it, and the guest was told in the chat; no phone rang, as no voice number has been bought. | `evidence/voice/20261223-browser-call.json`, `src/kipps/voice.ts`, `src/kipps/functions/voice.ts`, `tests/unit/voice.test.ts`, `config/nod.json` `kipps.voice.route` |

A security report was sent to Kipps privately on 22 December (`evidence/security-report-sent.json`). Functional platform problems
are in [KIPPS-FEEDBACK.md](KIPPS-FEEDBACK.md).

## Call the agent's functions yourself

Run the server locally with `bash demo/run.sh` (Docker). It prints the path secret for that run and a ready command. Two
examples, with `$S` as that secret:

```bash
# A question the hotel has written an answer for
curl -s -X POST http://localhost:3000/api/kipps/$S/answer_lookup \
     -H 'content-type: application/json' -d '{"question_en":"When is breakfast?","topic":"breakfast"}'

# Health: database, property, whether Kipps is configured
curl -s http://localhost:3000/api/health
```

The parameters of every function are in `kipps/functions.json`, which is also what the Kipps dashboard holds.

## Check the numbers

| Claim | Source | Re-run |
|---|---|---|
| 47 of 47 offline scenarios, 17 of 17 escalations, 0 wrong escalations | `evidence/suite/offline-202612222051.json` | `npm run suite:evidence` |
| Contacts written live: seven custom fields, read back from Kipps after an approved request | `evidence/live/20261221-contact-after.json`, `evidence/contacts/live-20261217.json` | needs a Kipps key (`npm run kipps:contacts-live`) |
| Kipps host and auth style | `evidence/spikes/S0.json`, `docs/P0.md` | needs a Kipps key |
| n8n node types exist in the published packages | `evidence/n8n/node-types.json` | `npm test` |
