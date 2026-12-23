<p align="center"><img src="docs/img/logo.svg" width="112" height="112" alt="Nod logo"></p>
<h1 align="center">Nod</h1>

<p align="center"><img src="https://img.shields.io/badge/track-02%20Support%3A%20resolution%20%2B%20escalation-181818" alt="Track 02 Support"> <img src="https://img.shields.io/badge/offline%20suite-47%20of%2047-ff2f00" alt="Offline suite 47 of 47"> <img src="https://img.shields.io/badge/licence-all%20rights%20reserved%2C%20judging%20%2B%20showcase%20grant-181818" alt="Licence: all rights reserved, judging and showcase grant"></p>

<p align="center"><b>A WhatsApp front desk for small hotels that acts inside the house rules and asks the manager only for the one yes.</b><br>
<a href="https://youtu.be/k-1_duaHwZA"><b>▶︎ Demo video, 3 min 19 s</b></a> · <a href="https://nod.sasateguh.com"><b>Live demo</b></a> · <a href="https://nod.sasateguh.com/stage">All three screens</a> · <a href="#judges-quick-start">Judges: quick start</a> · <a href="docs/deck.pdf">Pitch deck (PDF)</a> · <a href="#run-it">Run it</a> · <a href="#limits">Limits</a><br>
Built in Malaysia by <a href="https://aimanmalib.com">Aiman Malib</a></p>

On WhatsApp, 21 to 23 December, with me playing the guest:
- A late checkout approved with one tap 139 seconds after the ask; the guest got the answer in the same chat ([21 December](evidence/live/20261221-w3e11-attempt.json)).
- That guest's Kipps contact afterwards: stage `closed`, tag `nod:late_checkout:approved` ([reading](evidence/live/20261221-contact-after.json)).
- 19 of 20 planned guest messages, in four languages, got the right function call, and 5 of 5 planned escalations reached the manager, decided within 5 minutes ([23 December](evidence/live/20261223-rerun20.json); [what missed](#limits)); 3 of 3 Tamil messages got the right call and a Tamil answer ([reading](evidence/live/20261223-tamil.json)).
- A Hindi voice note (stock voice) opened the 4 pm checkout request it asked for ([23 December](evidence/live/voice-note-20261223-understood.json)).

**Judges, two minutes:** press **Play** on [/stage](https://nod.sasateguh.com/stage), then play the manager in [/try](https://nod.sasateguh.com/try).

<p align="center"><a href="https://youtu.be/k-1_duaHwZA"><img src="video/thumbnail.jpg" width="560" alt="Nod demo video"></a></p>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshot-desktop-dark.png"><img src="docs/images/screenshot-desktop.png" width="640" alt="Nod stage: the guest's WhatsApp, the manager's decision card with a YES stamp, and the front desk board"></picture> <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshot-mobile-dark.png"><img src="docs/images/screenshot-mobile.png" width="180" alt="Nod on iPhone: the manager's decision card with Approve and Decline"></picture></p>

Entry for the **Kipps.AI Developer Hackathon Season 2 (WhatsApp + Kipps)**, Track 02 · Support: WhatsApp Resolution + Escalation.
Built 13–23 December 2026. The hotel, its guests and their bookings are fictional.
The page scaffold is my pre-event starter code ([THIRD_PARTY.md](THIRD_PARTY.md)).

## Every submission must show

"Live" = done on the real Kipps account; "offline" = code and tests, not yet on WhatsApp.

| The Kipps idea sheet asks for | What Nod does | State | Proof |
|---|---|---|---|
| A contact created or updated in Kipps, with tags or custom fields | Saves the guest with seven custom fields and a tag, updates it on every status change | Live, from a guest chat | [contact read back](evidence/live/20261221-contact-after.json) |
| At least one action: qualify, book, quote or collect | **Book** a room move or checkout time in the (fictional) booking system; **quote** a pickup price from the rules | Late checkout and room move live; the rest offline, 47 of 47 | [late checkout](evidence/live/20261221-w3e11-attempt.json), [room move](evidence/live/20261222-judge-minutes-attempt.json), [suite](evidence/suite/offline-202612222051.json) |
| At least 2 automated follow-ups, time- or event-based | **Time:** reminder, backup, fallback for a silent manager. **Event:** rating, «is it fixed?»; No reopens | Offline; rating also asked and saved live | [`sla.test.ts`](tests/unit/sla.test.ts), [`csat.test.ts`](tests/unit/csat.test.ts), [`fixcheck.test.ts`](tests/unit/fixcheck.test.ts), [live rating](evidence/live/20261223-judge-first-minutes.json) |
| A stage change on the contact | Single-select `stage` follows the request (new, waiting_manager, decided, closed) | Live | [to waiting](evidence/live/20261220-contact.json), [to closed](evidence/live/20261221-contact-after.json) |
| Bonus: voice fallback when there's no WhatsApp reply | From the decision page the Kipps voice agent reads the request out; a spoken «approve» closed it | Live in the browser, 23 December; no phone rang | [call](evidence/voice/20261223-browser-call.json), [`voice.test.ts`](tests/unit/voice.test.ts) |

## Judges: quick start

1. **[/stage](https://nod.sasateguh.com/stage)**, press **Play**: one request moves across the guest's WhatsApp, the manager's
   decision card and the front desk board. A labelled replay.
2. **[/try](https://nod.sasateguh.com/try)**: pick a guest message, send it, then approve or decline as the manager and see what
   the guest is told. Pick "AC kharab hai, room badal do": the rules settle it.
3. **On WhatsApp:** send «judge mode» to [+447351995581](https://wa.me/447351995581?text=judge%20mode); you play guest and manager.
4. **[docs/JUDGE-GUIDE.md](docs/JUDGE-GUIDE.md)**: each judging criterion, and how to call the agent's functions.

## The problem

A guest at a small hotel writes on WhatsApp at 11 at night: the air conditioning is broken, can they change rooms. The person
holding the phone cannot give a free upgrade; the manager who can is off shift. So the guest waits, and reviews the wait. In [J.D. Power's 2025 North America hotel study](https://www.hotel-online.com/news/hotel-guests-want-smart-tvs-and-good-hotel-mobile-app-j-d-power-finds), 12% of stays had a problem, and
satisfaction fell from 677 to 460 out of 1,000 when one did. The request needed one yes from someone who was not there.

A chatbot alone makes this worse: it refuses, or promises what the hotel never agreed to.

## What Nod does

Nod is a Kipps WhatsApp agent, **Nod Desk**, joined to a small server that holds the hotel's rules. The agent talks; the server
decides. Every request takes three steps:

| Step | What happens | Kipps feature it uses | Code |
|---|---|---|---|
| `SAVE` | `lookup_booking` finds the stay, and the server saves the guest as a Kipps contact with seven custom fields (`booking_code`, `room`, `guest_lang`, `last_request`, `request_status`, `csat`, `stage`). | Contacts API, custom fields, Tag Contact | `src/kipps/contacts.ts` |
| `ACTION` | `request_action` runs the request through the hotel's rules. Inside them (check-out at 12:00 when the hotel is not full, a small fee waived once per stay) Nod acts and says what it did. Outside them, the duty manager gets one card: who asks, what they want, what was tried, which rule applies, a suggestion. One tap on a signed page decides; the server carries it out. | API Functions, `send-template`, Assign to Human Agent | `src/policy/`, `src/escalation/` |
| `FOLLOW-UP` | A silent manager is reminded at 5 minutes; at 10 the backup is paged and the guest updated; at 30 the rule's fallback applies and the guest is told. A closed request gets one question: how was it, 1 to 5? | `send-template`, `record_csat`, n8n (offline) | `src/escalation/sla.ts`, `src/csat/`, `n8n/` |

<p align="center"><img src="docs/img/architecture.png" width="820" alt="Architecture: guest and manager on WhatsApp, the Kipps agent and its functions, the Nod server, n8n (offline)"></p>

## How Nod uses Kipps

| Kipps part | How Nod uses it | State |
|---|---|---|
| WhatsApp agent | `Nod Desk`: fourteen rules (`kipps/agent.md`) and a knowledge base generated from config. Replies in the guest's language; told never to claim unconfirmed actions ([how that held](#limits)). | Applied ([record](evidence/kipps-apply/README.md)) |
| API Functions | `lookup_booking`, `answer_lookup`, `request_action`, `check_status`, `judge_mode`, `record_csat`, `record_fix_check`, `manager_inbox`, `manager_cards`, `guest_context`, `decide_request` (`kipps/functions.json`). | Ten API functions on the live agent ([reading](evidence/templates.json)); `decide_request` offline ([Limits](#limits)) |
| Built-in functions | Assign to Human Agent for safety words and "I want a person"; Tag Contact with the tag `check_status` returns. | On the live agent |
| Message templates | 12 files in `kipps/templates/`: manager cards, guest notice, rating question, fix check. | 8 submitted, 8 approved ([reading](evidence/templates.json)) |
| Contacts API | One contact per guest number. | Live: saved 24 times from one chat ([events](evidence/live/20261219-events.json)) |
| `send-template` | Cards, reminders, guest updates and the rating question. | Kipps accepted the live sends; none delivered ([Limits](#limits)) |
| n8n | `n8n/nod-follow-up.json` sends the ladder from n8n, not the server's timer. | Offline: checked by tests, not run inside n8n |
| Workflow builder | Flow `nod-manager-no-answer`: webhook trigger, reminder template, voice call ([file](kipps/flows/nod-manager-no-answer.json)). | Saved in Kipps ([check](evidence/flow/nod-manager-no-answer.json)); not run yet ([Limits](#limits)) |

A security report was [sent to Kipps privately](evidence/security-report-sent.json) on 22 December.

<p align="center"><img src="docs/img/n8n-follow-up.png" width="820" alt="n8n flow: read due steps from Nod, send through Kipps, report back"></p>

<p align="center"><img src="docs/img/kipps-flow.png" width="820" alt="Kipps workflow builder flow: webhook trigger from Nod, WhatsApp reminder to the manager, voice call after five minutes"></p>

## Why it is built this way

- **No language model on the server.** The Kipps agent understands the guest; the server applies written rules, so every
  decision traces to one ([D-N03](docs/decisions/D-N03-deterministic-server.md)).
- **One tap decides.** The signed link works once and expires ([D-N02](docs/decisions/D-N02-signed-decision-page.md)).
- **Deadlines live in the database.** A restart neither loses nor repeats a reminder
  ([D-N09](docs/decisions/D-N09-in-process-timers.md)).
- **No guest or manager numbers in git or logs.** Events carry a masked one ([D-N11](docs/decisions/D-N11-no-phone-numbers.md)).
- **Judge mode.** One person plays guest and manager in one chat
  ([D-N13](docs/decisions/D-N13-judge-mode.md)).

All records: [docs/02-DECISIONS.md](docs/02-DECISIONS.md).

## Run it

With Docker:

```bash
bash demo/run.sh            # builds the image, serves http://localhost:3000
```

No account or key needed.

With Node 22+:

```bash
npm ci
npm run build
npm run start        # http://localhost:3000
```

Pages and endpoints: [judge guide](docs/JUDGE-GUIDE.md#pages-and-endpoints). Environment variables:
[.env.example](.env.example).

## Change it without touching code

Hotel rules, prices, ladder minutes and card text are in `config/*.json`; guest replies in `config/lang/*.json`; the agent's
instructions, functions and templates in `kipps/`; website text in `messages/en.json` and `messages/ms.json`.

## Tests and evidence

```bash
bash scripts/gate.sh   # unit tests, 47 guest scenarios, type check, build
npm run suite          # the scenarios alone
npm run e2e            # WebKit on iPhone 13 and Chromium at 1440 px (needs a build)
```

The offline suite plays 47 guest conversations against a fake Kipps: 47 pass, all 17 that must reach a manager do, and none
escalates wrongly ([result](evidence/suite/offline-202612222051.json)).

Kipps API measurements: [docs/P0.md](docs/P0.md). Platform problems: [docs/KIPPS-FEEDBACK.md](docs/KIPPS-FEEDBACK.md).

## Limits

- **Live calls:** on 23 December one checkout question was looked up, not requested; the answer was right. One guest asked before the decision, so 4 of 5 heard it on asking ([each reply](evidence/live/20261223-rerun20-outcomes.json)). On 22 December another model gave two answers without a call, both wrong ([run](evidence/live/20261222-rerun20-outcomes.json)).
- **False approvals:** on 21 December the agent wrote a false approval five times live, in one old chat; the server had recorded none.
- **Unprompted messages:** on 23 December the manager's alert did not arrive ([reading](evidence/live/20261223-alert-no-arrival.json)).
- **Messages by template:** approved, but Meta refuses delivery with error 131042, a billing setting. The guest hears a decision only by writing again.
- **Voice:** in the browser, with a recorded voice as the manager; no voice number bought.
- **Deciding by a WhatsApp reply:** `decide_request` added 21 December, not yet called from a chat ([tries](evidence/live/20261221-decide-try.json)).
- **Follow-up ladder and n8n flow:** offline, against a fake Kipps. The Kipps workflow needs a voice number to start.

[All limits, measured](docs/LIMITS.md).

## Licence

All rights reserved. Judges and organisers of the Kipps.AI Developer Hackathon Season 2 may view, run and evaluate it; the
organisers may showcase it with attribution. No other rights, including commercial rights: [LICENSE](LICENSE). Third-party code and fonts: [THIRD_PARTY.md](THIRD_PARTY.md). Contributing, security and conduct:
[CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
