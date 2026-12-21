# Video script

Length 3:32.3 (limit 5:00). Built with `video/` (see [D45](../02-DECISIONS.md), [D46](../02-DECISIONS.md), [D60](../02-DECISIONS.md),
[D67](../02-DECISIONS.md), [D86](../02-DECISIONS.md) and [D102](../02-DECISIONS.md)); the mp4 is not in git. Every frame is a real
screen: the hosted product, the Kipps dashboard (URLs masked), a diagram in `docs/img`, the real WhatsApp chat of the second live
run on 19 December, or the captures of the eleventh try on 21 December (chat pane, decision page, Kipps contact and inbox: no
number, no name, no link; crops in `video/chat.json`). The opening says on screen that the run is real and the hotel, guest and
booking are fictional.

This cut is the third version ([D102](../02-DECISIONS.md)). It opens with the one escalation that went all the way round on
WhatsApp, and labels the Kipps dashboard part «UI» and the server part «Backend». The narration is the same recording as the second
version, reordered: the lines about a returning guest being read back and about the template test send are left out (neither was
seen in a live chat), and the honest-limits line ends before its voice-number clause (`scripts/video-trim-line.py`); what is not live
is shown on a card instead. The third version is unlisted on YouTube at https://youtu.be/AlM8BeLItiQ (3:32) and is the one the
README, the form and the site link; the second version (3:52) stays unlisted and is linked from nowhere.

| Starts | Screen | Narration | Proof |
|---|---|---|---|
| 0:00.6 | Real WhatsApp chat, eleventh try (21 Dec): «judge mode», «Could I keep the room until 2 pm tomorrow?», «I have asked the duty manager» with the decision link; then the decision page from that link | Keeping the room until two is outside the hotel's rules. So the agent tells the guest the duty manager has been asked, and Nod puts that one question on one card. On the demo site, one tap approves it. | `evidence/live/20261221-w3e11-attempt.json`, `evidence/live/20261221-escalation-complete.json` |
| 0:14.4 | The same decision page: rule, suggestion, APPROVED, what the guest is told; then the chat: «What's happening with my request?» → «The manager approved your request…» | On the card the manager sees the request, what the rules allow, and a suggestion. Approve, and the booking changes and the guest is told. | `evidence/live/20261221-w3e11-attempt.json` (`guest_answered`) |
| 0:21.9 | Card, no voice: 4 / 4 function calls reached Nod's server; request opened, approved 139 s later; guest asked again and got the answer in the same WhatsApp chat; Kipps contact: stage closed; beside it the tester's Kipps contact after the try (tags, custom fields, stage closed) | (none: read from the screen) | `evidence/live/20261221-w3e11-attempt.json`, `evidence/live/20261221-contact-after.json` |
| 0:28.8 | Real WhatsApp chat, second test run (chat pane only): Hindi, Hinglish, Malay; late checkout settled | A real WhatsApp chat with the Nod Desk agent on Kipps, from the second test run. The guest writes in Hindi, Hinglish and Malay, and the agent answers in the same language. A late checkout inside the rules is settled on the spot. | `evidence/live/20261219.json` lr-03 to lr-05, `video/chat.json` |
| 0:42.3 | Name card: logo, one line, URL, "fictional" line (end of the 30 s cut) | Nod: a WhatsApp front desk for small hotels, built on a Kipps WhatsApp agent. | — |
| 0:51.5 | Home page first screen (`/`) | A chatbot alone either refuses what it is unsure about, or promises what the hotel never agreed to. Nod acts inside the rules and asks a person only for the one yes. | README «The problem» |
| 1:03.5 | Kipps dashboard: Nod Desk instructions, functions list | Inside Kipps: the Nod Desk agent, its instructions and knowledge base, and the API functions it calls to look up a booking, act on a request and check its status. | `evidence/kipps-apply/` (dashboard screenshots), `evidence/kipps-apply/README.md` |
| 1:14.1 | Kipps dashboard: Manage Contact (room, guest_lang, stage) | Manage Contact lets the agent keep the guest's Kipps contact up to date: room, language and the stage of the request. | `evidence/kipps-apply/` |
| 1:21.6 | Kipps dashboard: functions list with Assign to Human Agent | Safety words, or a guest who asks for a person, go to a human at once through the Kipps Assign to Human Agent function. | `kipps/agent.md` rules 6–8, `evidence/kipps-apply/` |
| 1:29.3 | Architecture diagram (`docs/img/architecture.png`) | Kipps does the talking. Every action goes to Nod's server: a rules engine reads the hotel's policy from config files, and each request either settles inside the rules or becomes one card for the manager. | `docs/img/architecture.svg`, `src/` |
| 1:43.5 | `/try`: a Malay refund request waiting for the manager | Guests write in Hindi, Hinglish, English, Malay or Tamil, and the agent answers in the same language. Here a Malay refund request has gone to the manager. | `evidence/suite/offline-202612180033.json` |
| 1:52.8 | Home page, Follow-up ladder | If the manager stays silent, the follow-up ladder runs: a reminder at five minutes, the backup manager at ten, and the rule's fallback at thirty. Then the guest is asked for a rating. | `config/nod.json` `sla.ladder`, `tests/unit/sla.test.ts`, `tests/unit/csat.test.ts` |
| 2:03.5 | Home page, idea-sheet list: event-based follow-ups | Thirty minutes after an approved room move or repair, Nod asks the guest whether it works now. A no, or a rating of two or less, reopens the request, and the new card shows the first attempt. | `config/nod.json` `fix_check`, `reopen`; `tests/unit/fixcheck.test.ts` |
| 2:15.5 | Kipps flow `nod-manager-no-answer`, then the n8n canvas | The same ladder is saved as a flow in the Kipps flow builder, and exported as an n8n workflow that uses the Kipps node. | `evidence/flow/nod-manager-no-answer.json`, `n8n/` |
| 2:24.1 | Home page, Save: the guest's Kipps contact fields | Every guest is saved as a Kipps contact with seven custom fields and a stage. That write was made on the live Kipps account, for a fictional guest. | `evidence/contacts/live-20261217.json`, `evidence/contacts/live-20261217-stage.json` |
| 2:32.9 | `/board`, then `/settings` | The front desk board shows what waits for a manager and what was decided. Every rule lives in a config file, so the hotel changes a rule without touching code. | `config/`, `/settings` |
| 2:43.2 | 47 / 47 with the five languages, 17 of 17 escalations | All 47 offline guest scenarios pass, in English, Hindi, Hinglish, Malay and Tamil. All 17 that must reach a manager do. | `evidence/suite/offline-202612191819.json` |
| 2:54.5 | Real chat lr-15 (error reply) and lr-16 (night pickup sent up), then the last messages of the second run | What is not live yet is written down. In the second WhatsApp run, eighteen of twenty test messages called the right function, and three of the five planned escalations reached the manager. | `evidence/live/20261219.json`, `docs/LIMITS.md` |
| 3:05.6 | Card, no voice: Not live yet — template messages approved by Meta but refused on delivery (error 131042, a billing setting on the account); so the guest got the decision by writing again; no phone has rung for the manager's voice call; a returning guest's contact was not read back in a live chat; beside it the Kipps inbox «Delivery Failed», error 131042 | (none: read from the screen) | `evidence/live/20261221-w3e11-attempt.json`, `docs/LIMITS.md` |
| 3:14.9 | `/try`: send a guest message | To try it, open the site, send a guest message and play the manager. In judge mode the ladder runs on a fast clock: one minute takes six seconds. | `config/nod.json` `fast_clock` |
| 3:24.0 | End card: logo, URL, event and track | Nod. Try it at nod.sasateguh.com. | — |

## Live WhatsApp chat

The `buka` and `jujur2` scenes show the second live run (`evidence/live/20261219.json`); the opening and the two cards show the
eleventh try (`evidence/live/20261221-w3e11-attempt.json`). The crops come from the run's
WhatsApp Web captures, which stay outside git because they show the tester's own chat list:
`python3 scripts/video-chat-crop.py <frames dir>` writes them to `video/work/ui`. The reply time is not narrated: only 5 of
20 replies could be timed.

## Thumbnail

Upload `video/thumbnail.jpg` with the video (YouTube Studio, video details, Thumbnail). It is rendered from the hosted home page
by `npm run video:thumbnail` ([D47](../02-DECISIONS.md)); `video/thumbnail.json` says which commit it came from. Render it again
after the home hero or its title changes, and after upload check the plain `i.ytimg.com/vi/<id>/maxresdefault.jpg` URL shows it.
