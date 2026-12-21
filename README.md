<p align="center"><img src="docs/img/logo.svg" width="112" height="112" alt="Nod logo"></p>

<h1 align="center">Nod</h1>

<p align="center"><img src="https://img.shields.io/badge/track-02%20Support%3A%20resolution%20%2B%20escalation-181818" alt="Track 02 Support"> <img src="https://img.shields.io/badge/offline%20suite-47%20of%2047-ff2f00" alt="Offline suite 47 of 47"> <img src="https://img.shields.io/badge/licence-all%20rights%20reserved%2C%20judging%20%2B%20showcase%20grant-181818" alt="Licence: all rights reserved, with a judging grant and a showcase grant"></p>

<p align="center"><b>A WhatsApp front desk for small hotels that acts inside the house rules and asks the manager only for the one yes.</b><br>
<a href="https://youtu.be/AlM8BeLItiQ"><b>▶︎ Demo video, 3 min 32 s</b></a> · <a href="https://nod.sasateguh.com"><b>Live demo</b></a> · <a href="https://nod.sasateguh.com/stage">All three screens</a> · <a href="#judges-quick-start">Judges: quick start</a> · <a href="docs/deck.pdf">Pitch deck (PDF)</a> · <a href="#run-it">Run it</a> · <a href="#limits">Limits</a><br>
Built in Malaysia by <a href="https://aimanmalib.com">Aiman Malib</a></p>

All 47 offline guest scenarios pass in English, Hindi, Hinglish, Malay and Tamil, and all 17 that must reach a manager do.

<p align="center"><a href="https://youtu.be/AlM8BeLItiQ"><img src="video/thumbnail.jpg" width="560" alt="Nod demo video"></a></p>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshot-desktop-dark.png"><img src="docs/images/screenshot-desktop.png" width="640" alt="Nod stage: the guest's WhatsApp, the manager's decision card with a YES stamp, and the front desk board"></picture> <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshot-mobile-dark.png"><img src="docs/images/screenshot-mobile.png" width="180" alt="Nod on iPhone: the manager's decision card with Approve and Decline"></picture></p>

Entry for the **Kipps.AI Developer Hackathon Season 2 (WhatsApp + Kipps)**, Track 02 · Support: WhatsApp Resolution + Escalation.
Built 13–20 December 2026. The hotel, its guests and their bookings are fictional.
The page scaffold is our own pre-event starter code ([THIRD_PARTY.md](THIRD_PARTY.md)).

## Every submission must show

What the Kipps idea sheet asks every entry to show. "Live" = done on the real Kipps account; "offline" = code and tests, not yet on WhatsApp.

| The idea sheet asks for | What Nod does | State | Proof |
|---|---|---|---|
| A contact created or updated in Kipps, with tags or custom fields | Saves the guest with seven custom fields and a tag, updates it on every status change | Live, once, fictional guest | [`evidence/contacts/live-20261217.json`](evidence/contacts/live-20261217.json) |
| At least one action: qualify, book, quote or collect | **Book** a room move or checkout time in the (fictional) booking system; **quote** a pickup price from the rules | Offline, 47 of 47 | [`evidence/suite/offline-202612191819.json`](evidence/suite/offline-202612191819.json) |
| At least 2 automated follow-ups, time- or event-based | **Time:** reminder, backup, fallback for a silent manager. **Event:** rating, «is it fixed?»; No reopens | Offline | [`sla.test.ts`](tests/unit/sla.test.ts), [`csat.test.ts`](tests/unit/csat.test.ts), [`fixcheck.test.ts`](tests/unit/fixcheck.test.ts) |
| A stage change on the contact | Single-select `stage` follows the request (new, waiting_manager, decided, closed) | Live, once | [`evidence/contacts/live-20261217-stage.json`](evidence/contacts/live-20261217-stage.json) |
| Bonus: voice fallback when there's no WhatsApp reply | A Kipps voice call to a silent manager | Offline; off, no voice number | [`voice.test.ts`](tests/unit/voice.test.ts), [flow](evidence/flow/nod-manager-no-answer.json) |

## Judges: quick start

Two minutes, nothing to install:

1. Open **[nod.sasateguh.com/stage](https://nod.sasateguh.com/stage)** and press **Play**. One request moves across three screens:
   the guest's WhatsApp, the duty manager's decision card, and the front desk board: a labelled replay of the server's
   states, not a live chat.
2. Open **[/try](https://nod.sasateguh.com/try)**. Pick a guest message, send it, then play the manager: approve or decline,
   and see what the guest is told. Try "Can we check out at 11:30 tomorrow?": the rules settle it, no one asked.
3. Read **[docs/JUDGE-GUIDE.md](docs/JUDGE-GUIDE.md)**: where each judging criterion is answered, and how to call the
   server's agent functions yourself.

To run the whole server on your machine: `bash demo/run.sh` (Docker only; [Run it](#run-it)).

WhatsApp number connected ([reading](evidence/whatsapp.json)); second live run (19 Dec): 18 of 20 right calls, 3 of 5 escalations reached the manager ([run](evidence/live/20261219.json), [Limits](#limits)); four re-asked after fixes: 4 of 4 ([re-run](evidence/live/20261220-rerun.json)).

## The problem

A guest at a small hotel writes on WhatsApp at 11 at night: the air conditioning is broken, can they change rooms. The person
holding the phone cannot give a free upgrade; the manager who can is off shift. So the guest waits, writes again, and reviews
the wait rather than the room. Goodwill is lost in these gaps: questions with written answers nobody looks up, and requests
that need one yes from one person who is not there.

A chatbot alone makes this worse: it refuses whatever it is unsure of, or promises what the hotel never agreed to.
The hotel needs a front desk that knows its rules, acts inside them, and when a person must decide, puts one
clear question to the right person and carries out the answer.

## What Nod does

Nod is a Kipps WhatsApp agent, **Nod Desk**, joined to a small server that holds the hotel's rules. The agent talks; the server
decides. Every request goes through three steps:

| Step | What happens | Kipps feature it uses | Code |
|---|---|---|---|
| `SAVE` | The guest gives a booking code; `lookup_booking` finds the stay, and the server saves the guest as a Kipps contact with seven custom fields (`booking_code`, `room`, `guest_lang`, `last_request`, `request_status`, `csat`, `stage`). Every later status change updates the same contact. | Contacts API, custom fields, Tag Contact | `src/kipps/contacts.ts`, `src/kipps/contacts-api.ts` |
| `ACTION` | `request_action` runs the request through the policy engine. Inside the rules (check-out moved to 12:00 when the hotel is not full, an airport pickup inside the window, a small fee waived once per stay) Nod acts and says what it did. Outside them, the duty manager gets one WhatsApp card: who asks, what they want, what was tried, which rule applies, and a suggestion. One tap on a signed page decides; the server carries it out and tells the guest in their language. | API Functions, `send-template`, Assign to Human Agent | `src/policy/`, `src/escalation/`, `app/d/` |
| `FOLLOW-UP` | If the manager does not answer, a ladder reminds them at 5 minutes, pages the backup and updates the guest at 10, and at 30 applies the fallback the rule names and tells the guest. A closed request gets one question: how was it, 1 to 5? | `send-template`, API Functions (`record_csat`), n8n | `src/escalation/sla.ts`, `src/csat/`, `n8n/` |

Ladder minutes, rules, prices and every sentence the server sends are data in `config/`, not code.

<p align="center"><img src="docs/img/architecture.png" width="820" alt="Architecture: guest and manager on WhatsApp, the Kipps agent and its functions, the Nod server (policy engine, state machine, follow-up ladder), optional n8n"></p>

## How Nod uses Kipps

| Kipps part | How Nod uses it | State |
|---|---|---|
| WhatsApp agent | `Nod Desk`: thirteen rules (`kipps/agent.md`) and a hotel knowledge base generated from config (`kipps/knowledge/`). Replies in the guest's language; never claims an action that a function result did not confirm. | Applied and read back per field ([record](evidence/kipps-apply/README.md)); rule 13 not yet |
| API Functions | `lookup_booking`, `answer_lookup`, `request_action`, `check_status`, `judge_mode`, `record_csat`, `record_fix_check`, `manager_inbox`, `manager_cards`, `guest_context`, `decide_request` (`kipps/functions.json`), served at `POST /api/kipps/<secret>/<function>`. | Ten of eleven on the live agent, `decide_request` not yet ([reading](evidence/templates.json)), five reached from a chat ([count](evidence/live/20261219-function-reach.json)) |
| Built-in functions | Assign to Human Agent for safety words and "I want a person"; Tag Contact with the tag `check_status` returns. | On the live agent, plus Send WhatsApp Notification ([reading](evidence/templates.json)) |
| Message templates | 12 files in `kipps/templates/`: manager cards, guest notice, rating question, fix check. | 8 submitted, 8 approved ([reading](evidence/templates.json)) |
| Contacts API | One contact per guest number, seven custom fields, an outcome tag, updated on every status change. | Written live once with a fictional number ([evidence](evidence/contacts/live-20261217.json)) |
| `send-template` | The server sends cards, reminders, guest updates and the satisfaction question through Kipps. | Fake Kipps; one live rating and one live card send accepted ([rating](evidence/templates/send-20261218.json), [card](evidence/templates/send-20261219.json)) |
| n8n | `n8n/nod-follow-up.json` sends the follow-up ladder from n8n instead of the server's timer. | Checked by tests, not run inside n8n |
| Workflow builder | Flow `nod-manager-no-answer`: webhook trigger, reminder template, voice call ([file](kipps/flows/nod-manager-no-answer.json)). | Saved in Kipps ([check](evidence/flow/nod-manager-no-answer.json)); one trigger refused ([record](evidence/voice/20261218.json)) |

The follow-up ladder as an n8n flow, drawn from the flow file by `scripts/n8n-canvas.mjs`:

<p align="center"><img src="docs/img/n8n-follow-up.png" width="820" alt="n8n flow: every minute, read due steps from Nod, switch by step, send through Kipps, report back"></p>

<p align="center"><img src="docs/img/kipps-flow.png" width="820" alt="Kipps workflow builder flow: webhook trigger from Nod, WhatsApp reminder to the manager, voice call after five minutes"></p>

## Why it is built this way

- **No language model on the server.** The Kipps agent understands the guest; the server applies written rules, so every
  decision traces to a rule ([D-N03](docs/decisions/D-N03-deterministic-server.md)).
- **One decision, one tap.** The signed link works once and expires
  ([D-N02](docs/decisions/D-N02-signed-decision-page.md)).
- **Deadlines live in the database.** A restart does not lose a reminder or send one twice
  ([D-N09](docs/decisions/D-N09-in-process-timers.md)).
- **No phone numbers in git or logs.** Numbers stay in memory; events carry a masked one
  ([D-N11](docs/decisions/D-N11-no-phone-numbers.md)).
- **Judge mode.** A sandbox booking, a fast clock and the decision link in one chat: one person plays guest and manager ([D-N13](docs/decisions/D-N13-judge-mode.md)).

Decision records: [docs/decisions/](docs/decisions/) and [docs/02-DECISIONS.md](docs/02-DECISIONS.md).

## Run it

With Docker, from a clean clone:

```bash
bash demo/run.sh            # builds the image, serves http://localhost:3000
```

Random secrets, data in memory, a ready `curl` for an agent function; Ctrl-C removes the container. No account, key or
phone number is needed.

With Node 22 or newer:

```bash
npm ci
npm run build
npm run start        # http://localhost:3000
```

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

Every environment variable is listed, without values, in [.env.example](.env.example).

## Change it without touching code

| What | Where |
|---|---|
| Hotel rules, prices, ladder minutes, card text, credit budget, Kipps paths | `config/*.json` |
| What the server says to guests, in English, Hindi, Malay and Tamil | `config/lang/*.json` |
| The agent's instructions, functions and templates | `kipps/` (apply with `kipps/APPLY.md`) |
| Every sentence of the website, English and Malay | `messages/en.json`, `messages/ms.json` |

## Tests and evidence

```bash
bash scripts/gate.sh   # unit tests, the 47 guest scenarios, type check, production build
npm run suite          # the scenarios alone; suite:evidence also writes evidence/suite/
npm run e2e            # WebKit on iPhone 13 and Chromium at 1440 px (needs a build)
```

The offline suite plays 47 guest conversations against a fake Kipps
([evidence/suite/offline-202612191819.json](evidence/suite/offline-202612191819.json)):

| Group | Passed |
|---|---|
| Must escalate to the manager | 17 of 17 |
| Settled by the rules | 20 of 20 |
| Needs more information first | 4 of 4 |
| Teaches a new answer | 4 of 4 |
| Wrong escalations | 0 |
| Languages | English 13, Hindi 11, Hinglish 9, Malay 10, Tamil 4 |

Real Kipps API measurements: [docs/P0.md](docs/P0.md), `evidence/spikes/`. Platform problems we met:
[docs/KIPPS-FEEDBACK.md](docs/KIPPS-FEEDBACK.md).

## Limits

| Works today | Not yet |
|---|---|
| Kipps agent `Nod Desk` with ten API functions; second live run: 18 of 20 right calls ([run](evidence/live/20261219.json)) | 2 of 5 escalations missed, 1 sent up that did not need to; the guest hears a decision only by writing again ([try](evidence/live/20261221-w3e11-attempt.json)) |
| WhatsApp number connected to the agent ([reading](evidence/whatsapp.json)) | Card and guest notice approved; Meta refused delivery, error 131042 (business billing setting) ([try](evidence/live/20261220-w3e8-attempt.json)) |
| Contacts saved 24 times from a real WhatsApp chat ([events](evidence/live/20261219-events.json)) | `guest_context` not yet called from a chat |
| Manager card, signed decision page, follow-up ladder, satisfaction question, all tested against a fake Kipps | Rating question approved, sent once to the duty manager, not yet to a guest |
| n8n flow file checked against the published node packages | Not run inside an n8n instance |
| Voice call to the duty manager and its `voice_decision` function, tested against a fake Kipps | Off: no voice number; no phone has rung ([18 Dec](evidence/voice/20261218.json), [19 Dec](evidence/voice/20261219-x6.json)) |
| Website pages replay the server's states, and say so on screen | Not a live chat: the Kipps chat API serves web chatbots only (`evidence/spikes/S6-v2.json`) |

The full list, with what lifts each limit, is [`docs/LIMITS.md`](docs/LIMITS.md).

## Licence

All rights reserved, with a grant to the judges and organisers of the Kipps.AI Developer Hackathon Season 2 to view, run and
evaluate it. Kipps.AI may also showcase the repository, the demo video and the screenshots on its channels, with attribution,
for this event; no other rights, including commercial rights, are granted. See [LICENSE](LICENSE). Third-party code and fonts: [THIRD_PARTY.md](THIRD_PARTY.md). Contributing, security and conduct:
[CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
