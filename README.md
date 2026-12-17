<p align="center"><img src="docs/img/logo.svg" width="112" height="112" alt="Nod logo"></p>

<h1 align="center">Nod</h1>

<p align="center"><img src="https://img.shields.io/badge/track-02%20Support%3A%20resolution%20%2B%20escalation-181818" alt="Track 02 Support"> <img src="https://img.shields.io/badge/offline%20suite-44%20of%2044-ff2f00" alt="Offline suite 40 of 40"> <img src="https://img.shields.io/badge/licence-proprietary%2C%20judging%20grant-181818" alt="Licence: proprietary with a judging grant"></p>

<p align="center"><b>A WhatsApp front desk for small hotels that acts inside the house rules and asks the manager only for the one yes.</b><br>
<a href="https://nod.sasateguh.com"><b>Live demo</b></a> · <a href="https://nod.sasateguh.com/stage">All three screens</a> · <a href="#judges-quick-start">Judges: quick start</a> · <a href="#run-it">Run it</a> · <a href="#limits">Limits</a><br>
Built in Malaysia by <a href="https://aimanmalib.com">Aiman Malib</a></p>

All 44 offline guest scenarios pass in English, Hindi, Hinglish, Malay and Tamil, and all 16 that must reach a manager do.

<p align="center"><img src="docs/images/screenshot-desktop.png" width="640" alt="Nod stage: the guest's WhatsApp, the manager's decision card with a YES stamp, and the front desk board"> <img src="docs/images/screenshot-mobile.png" width="180" alt="Nod on iPhone: the manager's decision card with Approve and Decline"></p>

Entry for the **Kipps.AI Developer Hackathon Season 2 (WhatsApp + Kipps)**, Track 02 · Support: WhatsApp Resolution + Escalation.
Built during build week, 13–20 December 2026. The hotel, its guests and their bookings are fictional.
The page scaffold (design tokens, `components/kit`, deploy script) is our own starter code written before build week; see
[THIRD_PARTY.md](THIRD_PARTY.md).

## Every submission must show

The five lines of the Kipps idea sheet, and where Nod stands on each today. "Live, measured" means done against the real Kipps
account and recorded in the file named; "built, offline-tested" means the code exists and the tests in that file pass, but it has
not run on WhatsApp yet.

| Idea sheet line | What Nod does | State | Proof |
|---|---|---|---|
| A contact created or updated in Kipps, with tags or custom fields | Saves the guest as a Kipps contact with six custom fields and a tag on `lookup_booking`, then updates the same contact on every status change | Live, measured once with a fictional guest | [`evidence/contacts/live-20261217.json`](evidence/contacts/live-20261217.json) |
| At least 1 AI action: qualify, book, quote or collect | **Book:** a room move or new checkout time is written to the (fictional) booking system. **Quote:** an airport pickup inside the allowed hours returns its price from the hotel's rules | Built, offline-tested (44 of 44 scenarios) | [`evidence/suite/offline-202612171433.json`](evidence/suite/offline-202612171433.json) |
| At least 2 automated follow-ups, time- or event-based | **Time:** a silent manager gets a reminder, then the backup is paged and the guest is updated, then the rule's fallback applies. **Event:** a closed request sends the guest a 1-to-5 rating question | Built, offline-tested; templates await WhatsApp approval | [`tests/unit/sla.test.ts`](tests/unit/sla.test.ts), [`tests/unit/csat.test.ts`](tests/unit/csat.test.ts) |
| A stage change on the contact | The contact's `request_status` field follows the request: waiting for the manager, then approved, declined or closed | Live, measured once: written as `approved` on the second update | [`evidence/contacts/live-20261217.json`](evidence/contacts/live-20261217.json) |
| Bonus: voice fallback when there's no WhatsApp reply | An unanswered manager card can trigger a Kipps voice call to the manager | Built, offline-tested; switched off, no voice number bought | [`tests/unit/voice.test.ts`](tests/unit/voice.test.ts), [`evidence/spikes/S8.json`](evidence/spikes/S8.json) |

## Judges: quick start

Two minutes, nothing to install:

1. Open **[nod.sasateguh.com/stage](https://nod.sasateguh.com/stage)** and press **Play**. One request moves across three screens:
   the guest's WhatsApp, the duty manager's decision card, and the front desk board. The stage replays the states the server
   goes through; it is a labelled walkthrough, not a live chat.
2. Open **[/try](https://nod.sasateguh.com/try)**. Pick a guest message, send it, then play the manager: approve or decline,
   and see what the guest is told. Try "Can we check out at 11:30 tomorrow?" to see a request the rules settle with no one asked.
3. Read **[docs/JUDGE-GUIDE.md](docs/JUDGE-GUIDE.md)**: where each judging criterion is answered, and how to call the
   server's agent functions yourself.

To run the whole server on your machine: `bash demo/run.sh` (Docker only; see [Run it](#run-it)).

What is live today and what is not is stated plainly under [Limits](#limits): the Kipps agent is set up and the server writes
real Kipps contacts. The WhatsApp number is connected to the agent since 17 December ([reading](evidence/whatsapp.json)), but no guest
conversation on it has been measured yet.

## The problem

A guest at a small hotel writes on WhatsApp at 11 at night: the air conditioning is broken, can they change rooms. The person
holding the phone cannot give a free upgrade; the manager who can is off shift. So the guest waits, writes again, and leaves a
review about the wait rather than the room. Small properties lose most of their goodwill in exactly these gaps: questions with
written answers that nobody looks up, and requests that need one yes from one person who is not there.

A chatbot alone makes this worse. It either refuses everything it is unsure about, or it promises things the hotel never
agreed to. What the hotel needs is a front desk that knows its rules, acts inside them, and when a person must decide, puts one
clear question in front of the right person and carries out the answer.

## What Nod does

Nod is a Kipps WhatsApp agent, **Nod Desk**, joined to a small server that holds the hotel's rules. The agent talks; the server
decides. Every request goes through three steps:

| Step | What happens | Kipps feature it uses | Code |
|---|---|---|---|
| `SAVE` | The guest gives a booking code; `lookup_booking` finds the stay, and the server saves the guest as a Kipps contact with six custom fields (`booking_code`, `room`, `guest_lang`, `last_request`, `request_status`, `csat`). Every later status change updates the same contact. | Contacts API, custom fields, Tag Contact | `src/kipps/contacts.ts`, `src/kipps/contacts-api.ts` |
| `ACTION` | `request_action` runs the request through the policy engine. Inside the rules (check-out moved to 12:00 when the hotel is not full, an airport pickup inside the window, a small fee waived once per stay) Nod acts and says what it did. Outside them, the duty manager gets one WhatsApp card: who asks, what they want, what was tried, which rule applies, and a suggestion. One tap on a signed page approves or declines, the server carries it out, and the guest is told in their language. | API Functions, `send-template`, Assign to Human Agent | `src/policy/`, `src/escalation/`, `app/d/` |
| `FOLLOW-UP` | Nobody waits in silence. If the manager does not answer, a ladder reminds them at 5 minutes, pages the backup and updates the guest at 10, and at 30 applies the fallback the rule names and tells the guest. After a request closes, the guest gets one question: how was it, 1 to 5. | `send-template`, API Functions (`record_csat`), n8n | `src/escalation/sla.ts`, `src/csat/`, `n8n/` |

The ladder minutes, the rules, the prices and every sentence the server sends are data in `config/`, not code.

<p align="center"><img src="docs/img/architecture.png" width="820" alt="Architecture: guest and manager on WhatsApp, the Kipps agent and its API functions, the Nod server with policy engine, state machine and follow-up ladder, and an optional n8n flow"></p>

## How Nod uses Kipps

| Kipps part | How Nod uses it | State |
|---|---|---|
| WhatsApp agent | `Nod Desk`: ten rules (`kipps/agent.md`) and a hotel knowledge base generated from config (`kipps/knowledge/`). Replies in the guest's language; never claims an action that a function result did not confirm. | Applied in the Kipps dashboard, read back field by field ([record](evidence/kipps-apply/README.md)) |
| API Functions | `lookup_booking`, `answer_lookup`, `request_action`, `check_status`, `judge_mode`, `record_csat` (`kipps/functions.json`), served at `POST /api/kipps/<secret>/<function>`. | First five applied and answering on the hosted server; `record_csat` waits for the next apply |
| Built-in functions | Assign to Human Agent for safety words and "I want a person"; Tag Contact with the tag `check_status` returns. | Assign applied; Tag Contact is in the instructions |
| Message templates | Nine templates in `kipps/templates/`: the manager card and its buttons, guest updates in English, Hindi, Malay and Tamil, and the satisfaction question in English, Hindi and Tamil. | Files ready; not submitted for approval yet (`evidence/templates.json`) |
| Contacts API | One contact per guest number, six custom fields, an outcome tag, updated on every status change. | Written live once with a fictional number ([evidence](evidence/contacts/live-20261217.json)) |
| `send-template` | The server sends cards, reminders, guest updates and the satisfaction question through Kipps. | Tested against a fake Kipps |
| n8n | `n8n/nod-follow-up.json` sends the follow-up ladder from n8n instead of the server's timer. | Checked by tests, not run inside n8n |

The follow-up ladder as an n8n flow, drawn from the flow file by `scripts/n8n-canvas.mjs`:

<p align="center"><img src="docs/img/n8n-follow-up.png" width="820" alt="n8n flow: every minute, read due steps from Nod, switch by step, send through Kipps, report back"></p>

## Why it is built this way

- **No language model on the server.** The Kipps agent understands the guest; the server only applies written rules, so the same
  request always gets the same answer and every decision can be traced to a rule ([D-N03](docs/decisions/D-N03-deterministic-server.md)).
- **One decision, one tap.** The manager card carries everything needed to decide. The signed link works once and expires
  ([D-N02](docs/decisions/D-N02-signed-decision-page.md)).
- **Deadlines live in the database.** A restart does not lose a reminder or send one twice
  ([D-N09](docs/decisions/D-N09-in-process-timers.md)).
- **No phone numbers in git or logs.** Events carry a masked number; numbers stay in memory only
  ([D-N11](docs/decisions/D-N11-no-phone-numbers.md)).
- **Judge mode.** Typing "judge mode" to the agent gives a sandbox booking, a fast clock, and the decision link in the same chat,
  so one person can play guest and manager ([D-N13](docs/decisions/D-N13-judge-mode.md)).

Every decision has a record in [docs/decisions/](docs/decisions/) and [docs/02-DECISIONS.md](docs/02-DECISIONS.md).

## Run it

With Docker, from a clean clone:

```bash
bash demo/run.sh            # builds the image, serves http://localhost:3000
```

The script makes random secrets for the run, keeps data in memory, prints a ready `curl` for an agent function, and removes the
container when you press Ctrl-C. It works with the bash 3.2 that ships with macOS. No account, key or phone number is needed.

With Node 22 or newer:

```bash
npm ci
npm run build
npm run start        # http://localhost:3000
```

| Page | What it shows |
|---|---|
| `/` | The problem, save / action / follow-up, who talks to whom, the suite results, and the true state of every Kipps part |
| `/try` | Send a guest message, then play the manager |
| `/stage` | Guest, manager and front desk board on one screen |
| `/board` | The live desk: requests waiting for a manager with their follow-up countdown, decisions, requests the rules settled, and the event log; refreshes every 2 s |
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
| Fonts, type scale, spacing, colours | `design/tokens.json`, then `npm run tokens` |

## Tests and evidence

```bash
bash scripts/gate.sh   # unit tests, the 44 guest scenarios, type check, production build
npm run suite          # the scenarios alone; suite:evidence also writes evidence/suite/
npm run e2e            # WebKit on iPhone 13 and Chromium at 1440 px (needs a build)
```

The offline suite plays 44 guest conversations against a fake Kipps and a frozen fictional stay plan
([evidence/suite/offline-202612171433.json](evidence/suite/offline-202612171433.json)):

| Group | Passed |
|---|---|
| Must escalate to the manager | 16 of 16 |
| Settled by the rules | 20 of 20 |
| Needs more information first | 4 of 4 |
| Teaches a new answer | 4 of 4 |
| Wrong escalations | 0 |
| Languages | English 12, Hindi 10, Hinglish 8, Malay 10, Tamil 4 |

Measurements against the real Kipps API are in [docs/P0.md](docs/P0.md) and `evidence/spikes/`; the live Contacts write is in
`evidence/contacts/`. Problems we met on the platform, none of them security issues, are in
[docs/KIPPS-FEEDBACK.md](docs/KIPPS-FEEDBACK.md).

## Limits

| Works today | Not yet |
|---|---|
| Kipps agent `Nod Desk` applied with five API functions; hosted server answers them | No guest conversation on WhatsApp measured yet |
| WhatsApp number connected to the agent ([reading](evidence/whatsapp.json)) | Templates not submitted for approval, so cards and updates cannot reach a phone |
| Contacts written live with a fictional number | Contacts not yet written from a guest's chat |
| Manager card, signed decision page, follow-up ladder, satisfaction question, all tested against a fake Kipps | Satisfaction question on the hosted server, not yet sent to a real guest (templates not approved) |
| n8n flow file checked against the published node packages | Not run inside an n8n instance |
| Voice call to the duty manager and its `voice_decision` function, tested against a fake Kipps | Switched off: no voice number bought, no call placed |
| Website pages replay the server's states, and say so on screen | Not a live chat: the Kipps chat API serves web chatbots only (`evidence/spikes/S6-v2.json`) |

The full list, with what lifts each limit, is [`docs/LIMITS.md`](docs/LIMITS.md).

## Licence

Proprietary, with a grant to the judges and organisers of the Kipps.AI Developer Hackathon Season 2 to view, run and evaluate it:
see [LICENSE](LICENSE). Third-party code and fonts: [THIRD_PARTY.md](THIRD_PARTY.md). Contributing, security and conduct:
[CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
