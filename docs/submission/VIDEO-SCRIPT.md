# Video script

Length 4:22.8 (limit 5:00). Built with `video/` (see [D45](../02-DECISIONS.md), [D46](../02-DECISIONS.md) and [D60](../02-DECISIONS.md)); the mp4 is not in git.
The product screens were shot from the hosted 0.2.19.
Every frame is a real screen: the hosted product, the Kipps dashboard (URLs masked) or a diagram in `docs/img`. The stage is a replay
of the server's states and says so on screen; the hotel, guests and bookings are fictional. The first 30 seconds stand alone.

| Starts | Screen | Narration | Proof |
|---|---|---|---|
| 0:00.5 | Stage replay: the guest's Hinglish message, rules checked (`/stage`) | Eleven at night. The air conditioning in room 104 is broken, and the guest asks for another room. The person who can say yes is off shift. | `data/demo.json`; stage labelled as a replay |
| 0:10.0 | Stage replay → manager card on `/try` → approved | Nod checks the booking and the hotel's rules, then asks the duty manager one question on one card. One tap, and the guest has the answer in their own language. | `data/demo.json`, `tests/e2e/judge-path.spec.ts` |
| 0:20.2 | Name card: logo, one line, URL (end of the 30 s cut) | Nod: a WhatsApp front desk for small hotels, built on a Kipps WhatsApp agent. | — |
| 0:30.5 | Home page first screen (`/`) | A chatbot alone either refuses what it is unsure about, or promises what the hotel never agreed to. Nod acts inside the rules and asks a person only for the one yes. | README «The problem» |
| 0:43.5 | Kipps dashboard: Nod Desk instructions, functions list | Inside Kipps: the Nod Desk agent, its instructions and knowledge base, and the API functions it calls to look up a booking, act on a request and check its status. | `evidence/kipps-apply/` (dashboard screenshots), `evidence/kipps-apply/README.md` |
| 0:54.2 | Kipps dashboard: Manage Contact (room, guest_lang, stage) | Manage Contact lets the agent keep the guest's Kipps contact up to date: room, language and the stage of the request. | `evidence/kipps-apply/` |
| 1:01.8 | Kipps dashboard: `guest_context` function | When a guest writes again, the agent reads back only the room, the language and the stage from the contact. The booking code stays behind the booking lookup. | `evidence/spikes/S9-contact-read.json` |
| 1:11.5 | Kipps dashboard: functions list with Assign to Human Agent | Safety words, or a guest who asks for a person, go to a human at once through the Kipps Assign to Human Agent function. | `kipps/agent.md` rules 6–8, `evidence/kipps-apply/` |
| 1:19.2 | Architecture diagram (`docs/img/architecture.png`) | Kipps does the talking. Every action goes to Nod's server: a rules engine reads the hotel's policy from config files, and each request either settles inside the rules or becomes one card for the manager. | `docs/img/architecture.svg`, `src/` |
| 1:33.0 | Architecture diagram, closer | Every timer lives in the database, so a restart loses none of them, and each booking can ask for at most 20 actions an hour. | `tests/unit/sla.test.ts`, `fixcheck.test.ts`, `csat.test.ts` (restart cases), `config/nod.json` `rate_limits` |
| 1:42.5 | `/try`: decision card, then approved | On the card the manager sees the request, what the rules allow, and a suggestion. Approve, and the booking changes and the guest is told. | `tests/e2e/judge-path.spec.ts` |
| 1:51.3 | `/try`: late checkout settled without a person | A late checkout inside the rules needs no one. Nod settles it and replies straight away. | `config/escalation.json`, `tests/e2e/judge-path.spec.ts` |
| 1:57.2 | `/try`: a Malay refund request waiting for the manager | Guests write in Hindi, Hinglish, English, Malay or Tamil, and the agent answers in the same language. Here a Malay refund request has gone to the manager. | `evidence/suite/offline-202612180033.json` |
| 2:07.0 | Home page, Follow-up ladder | If the manager stays silent, the follow-up ladder runs: a reminder at five minutes, the backup manager at ten, and the rule's fallback at thirty. Then the guest is asked for a rating. | `config/nod.json` `sla.ladder`, `tests/unit/sla.test.ts`, `tests/unit/csat.test.ts` |
| 2:18.3 | Home page, idea-sheet list: event-based follow-ups | Thirty minutes after an approved room move or repair, Nod asks the guest whether it works now. A no, or a rating of two or less, reopens the request, and the new card shows the first attempt. | `config/nod.json` `fix_check`, `reopen`; `tests/unit/fixcheck.test.ts` |
| 2:30.8 | Card: 4 / 8 templates approved by Meta, the four names | The rating and fix-check messages are WhatsApp templates that Meta has approved, in English and Hindi. One rating request went out through the live Kipps account as a test. | `evidence/templates.json`, `evidence/templates/send-20261218.json` |
| 2:42.5 | Kipps flow `nod-manager-no-answer`, then the n8n canvas | The same ladder is saved as a flow in the Kipps flow builder, and exported as an n8n workflow that uses the Kipps node. | `evidence/flow/nod-manager-no-answer.json`, `n8n/` |
| 2:52.1 | Home page, Save: the guest's Kipps contact fields | Every guest is saved as a Kipps contact with seven custom fields and a stage. That write was made on the live Kipps account, for a fictional guest. | `evidence/contacts/live-20261217.json`, `evidence/contacts/live-20261217-stage.json` |
| 3:01.6 | Kipps dashboard: `manager_inbox` function | A manager on the list can also message the bot and ask for cards. Nod sends back every request waiting for them, each with its decision link. | `config/nod.json` `manager_inbox`, `kipps/functions.json` |
| 3:10.0 | `/board`, then `/settings` | The front desk board shows what waits for a manager and what was decided. Every rule lives in a config file, so the hotel changes a rule without touching code. | `config/`, `/settings` |
| 3:20.6 | `/board/learned`: taught answers | When a manager answers a new question and keeps it for future guests, the agent reuses that answer. The hotel can undo any taught answer here. | `src/learn/`, `messages/en.json` `learned` |
| 3:30.8 | Home page, "Every submission must show" | The site lists the five things the Kipps idea sheet asks every entry to show, how real each one is today, and the file that proves it. | `data/demo.json` `mustShow` |
| 3:40.4 | 46 / 46 with the five languages, 16 of 16 escalations | All 46 offline guest scenarios pass, in English, Hindi, Hinglish, Malay and Tamil. All 16 that must reach a manager do. | `evidence/suite/offline-202612180033.json` |
| 3:51.7 | Home page, "How Nod uses Kipps, and what is live" | What is not live yet is written down. In the first WhatsApp run, twelve of twenty test messages called the right function, and none reached a manager. The voice call stays off without a voice number. | `evidence/live/20261218-windows.md`, `docs/LIMITS.md` |
| 4:04.2 | `/try`: send a guest message | To try it, open the site, send a guest message and play the manager. In judge mode the ladder runs on a fast clock: one minute takes six seconds. | `config/nod.json` `fast_clock` |
| 4:14.5 | End card: logo, URL, event and track | Nod. Try it at nod.sasateguh.com. | — |

## After the live WhatsApp run

Replace the `buka` and `nod` scenes with the screen recording of the first live run and rewrite those two narration lines from
`evidence/live/<date>.json` (real reply time, not an estimate). The rest of the film keeps its timings.

## Thumbnail

Upload `video/thumbnail.jpg` with the video (YouTube Studio, video details, Thumbnail). It is rendered from the hosted home page
by `npm run video:thumbnail` ([D47](../02-DECISIONS.md)); `video/thumbnail.json` says which commit it came from. Render it again
after the home hero or its title changes, and after upload check the plain `i.ytimg.com/vi/<id>/maxresdefault.jpg` URL shows it.
