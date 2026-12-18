# Video script

Length 2:35.3 (limit 5:00). Built with `video/` (see [D45](../02-DECISIONS.md)); the mp4 is not in git.
Every frame is a real screen: the hosted product, the Kipps dashboard (URLs masked) or a diagram in `docs/img`. The stage is a replay
of the server's states and says so on screen; the hotel, guests and bookings are fictional. The first 30 seconds stand alone.

| Starts | Screen | Narration | Proof |
|---|---|---|---|
| 0:00.5 | Stage replay: the guest's Hinglish message, rules checked (`/stage`) | Eleven at night. The air conditioning in room 104 is broken, and the guest asks for another room. The person who can say yes is off shift. | `data/demo.json`; stage labelled as a replay |
| 0:09.9 | Stage replay → manager card on `/try` → approved | Nod checks the booking and the hotel's rules, then asks the duty manager one question on one card. One tap, and the guest has the answer in their own language. | `data/demo.json`, `tests/e2e/judge-path.spec.ts` |
| 0:20.1 | Name card: logo, one line, URL (end of the 30 s cut) | Nod: a WhatsApp front desk for small hotels, built on a Kipps WhatsApp agent. | — |
| 0:30.4 | Home page first screen (`/`) | A chatbot alone either refuses what it is unsure about, or promises what the hotel never agreed to. Nod acts inside the rules and asks a person only for the one yes. | README «The problem» |
| 0:42.4 | Kipps dashboard: Nod Desk instructions, functions list, `guest_context` function | Inside Kipps: the Nod Desk agent, its instructions and knowledge base, and the API functions it calls to look up a booking, act on a request and check its status. | `evidence/kipps-apply/` (dashboard screenshots), `evidence/kipps-apply/README.md` |
| 0:53.0 | Kipps dashboard: Manage Contact (room, guest_lang, stage) | Manage Contact lets the agent keep the guest's Kipps contact up to date: room, language and the stage of the request. | `evidence/kipps-apply/` |
| 1:00.5 | Architecture diagram (`docs/img/architecture.png`) | Kipps does the talking. Every action goes to Nod's server: a rules engine reads the hotel's policy from config files, and each request either settles inside the rules or becomes one card for the manager. | `docs/img/architecture.svg`, `src/` |
| 1:15.2 | `/try`: decision card, then approved | On the card the manager sees the request, what the rules allow, and a suggestion. Approve, and the booking changes and the guest is told. | `tests/e2e/judge-path.spec.ts` |
| 1:24.0 | `/try`: late checkout settled without a person | A late checkout inside the rules needs no one. Nod settles it and replies straight away. | `config/escalation.json`, `tests/e2e/judge-path.spec.ts` |
| 1:29.8 | Home page, Follow-up ladder | If the manager stays silent, the follow-up ladder runs: a reminder at five minutes, the backup manager at ten, and the rule's fallback at thirty. Then the guest is asked for a rating. | `config/nod.json` `sla.ladder`, `tests/unit/sla.test.ts`, `tests/unit/csat.test.ts` |
| 1:40.6 | Kipps flow `nod-manager-no-answer`, then the n8n canvas | The same ladder is saved as a flow in the Kipps flow builder, and exported as an n8n workflow that uses the Kipps node. | `evidence/flow/nod-manager-no-answer.json`, `n8n/` |
| 1:50.2 | Home page, Save: the guest's Kipps contact fields | Every guest is saved as a Kipps contact with seven custom fields and a stage. That write was made on the live Kipps account, for a fictional guest. | `evidence/contacts/live-20261217.json`, `evidence/contacts/live-20261217-stage.json` |
| 1:59.0 | `/board`, then `/settings` | The front desk board shows what waits for a manager and what was decided. Every rule lives in a config file, so the hotel changes a rule without touching code. | `config/`, `/settings` |
| 2:08.8 | 46 / 46 with the five languages, 16 of 16 escalations | All 46 offline guest scenarios pass, in English, Hindi, Hinglish, Malay and Tamil. All 16 that must reach a manager do. | `evidence/suite/offline-202612180033.json` |
| 2:20.1 | Home page, "How Nod uses Kipps, and what is live" | What is not live yet is written down: the voice call stays off without a voice number. The limits are listed in the repository. | `docs/LIMITS.md` |
| 2:28.0 | End card: logo, URL, event and track | Nod. Try it at nod.sasateguh.com. | — |

## After the live WhatsApp run

Replace the `buka` and `nod` scenes with the screen recording of the first live run and rewrite those two narration lines from
`evidence/live/<date>.json` (real reply time, not an estimate). The rest of the film keeps its timings.
