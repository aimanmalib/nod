# Video script

Length 3:51.8 (limit 5:00). Built with `video/` (see [D45](../02-DECISIONS.md), [D46](../02-DECISIONS.md), [D60](../02-DECISIONS.md)
[D67](../02-DECISIONS.md) and [D86](../02-DECISIONS.md)); the mp4 is not in git. The product screens were shot from the hosted 1.0.4.
Every frame is a real screen: the hosted product, the Kipps dashboard (URLs masked), a diagram in `docs/img`, or the real WhatsApp
chat of the second live run on 19 December (chat pane only: no number, no chat list; crops in `video/chat.json`). The opening says
on screen that the chat is real and the hotel, guests and bookings are fictional. The first 38 seconds, to the end of the name
card, stand alone.

This cut is the second version ([D86](../02-DECISIONS.md)), unlisted on YouTube at https://youtu.be/KEORZb2CeD0 (3:52). The
README, the form and the home page's judge steps link it ([D87](../02-DECISIONS.md)). The first version (4:32.6) stays unlisted
as the older cut and is linked from nowhere: its 3:09 line describes the manager inbox as something a manager can reach by
message, and no WhatsApp run has shown that.


| Starts | Screen | Narration | Proof |
|---|---|---|---|
| 0:00.5 | Real WhatsApp chat, second test run (chat pane only): Hindi, Hinglish, Malay; late checkout settled | A real WhatsApp chat with the Nod Desk agent on Kipps, from the second test run. The guest writes in Hindi, Hinglish and Malay, and the agent answers in the same language. A late checkout inside the rules is settled on the spot. | `evidence/live/20261219.json` lr-03 to lr-05, `video/chat.json` |
| 0:14.1 | Same chat: "keep the room until 2 pm", then "I have asked the duty manager", then a sample card on `/try` (a room change, badged "Demo site replay with a sample request") → approved | Keeping the room until two is outside the hotel's rules. So the agent tells the guest the duty manager has been asked, and Nod puts that one question on one card. On the demo site, one tap approves it. | `evidence/live/20261219.json` lr-06, `tests/e2e/judge-path.spec.ts` |
| 0:28.0 | Name card: logo, one line, URL, "fictional" line (end of the 30 s cut) | Nod: a WhatsApp front desk for small hotels, built on a Kipps WhatsApp agent. | — |
| 0:38.3 | Home page first screen (`/`) | A chatbot alone either refuses what it is unsure about, or promises what the hotel never agreed to. Nod acts inside the rules and asks a person only for the one yes. | README «The problem» |
| 0:51.3 | Kipps dashboard: Nod Desk instructions, functions list | Inside Kipps: the Nod Desk agent, its instructions and knowledge base, and the API functions it calls to look up a booking, act on a request and check its status. | `evidence/kipps-apply/` (dashboard screenshots), `evidence/kipps-apply/README.md` |
| 1:02.0 | Kipps dashboard: Manage Contact (room, guest_lang, stage) | Manage Contact lets the agent keep the guest's Kipps contact up to date: room, language and the stage of the request. | `evidence/kipps-apply/` |
| 1:09.5 | Kipps dashboard: `guest_context` function | When a guest writes again, the agent reads back only the room, the language and the stage from the contact. The booking code stays behind the booking lookup. | `evidence/spikes/S9-contact-read.json` |
| 1:19.2 | Kipps dashboard: functions list with Assign to Human Agent | Safety words, or a guest who asks for a person, go to a human at once through the Kipps Assign to Human Agent function. | `kipps/agent.md` rules 6–8, `evidence/kipps-apply/` |
| 1:27.0 | Architecture diagram (`docs/img/architecture.png`) | Kipps does the talking. Every action goes to Nod's server: a rules engine reads the hotel's policy from config files, and each request either settles inside the rules or becomes one card for the manager. | `docs/img/architecture.svg`, `src/` |
| 1:40.7 | `/try`: decision card, then approved | On the card the manager sees the request, what the rules allow, and a suggestion. Approve, and the booking changes and the guest is told. | `tests/e2e/judge-path.spec.ts` |
| 1:49.6 | `/try`: a Malay refund request waiting for the manager | Guests write in Hindi, Hinglish, English, Malay or Tamil, and the agent answers in the same language. Here a Malay refund request has gone to the manager. | `evidence/suite/offline-202612180033.json` |
| 1:59.4 | Home page, Follow-up ladder | If the manager stays silent, the follow-up ladder runs: a reminder at five minutes, the backup manager at ten, and the rule's fallback at thirty. Then the guest is asked for a rating. | `config/nod.json` `sla.ladder`, `tests/unit/sla.test.ts`, `tests/unit/csat.test.ts` |
| 2:10.7 | Home page, idea-sheet list: event-based follow-ups | Thirty minutes after an approved room move or repair, Nod asks the guest whether it works now. A no, or a rating of two or less, reopens the request, and the new card shows the first attempt. | `config/nod.json` `fix_check`, `reopen`; `tests/unit/fixcheck.test.ts` |
| 2:23.2 | Card: 8 / 8 templates approved by Meta, the eight names | Eight WhatsApp templates are approved by Meta: the rating, the fix check and the request notice in English and Hindi, and two for the manager card. One rating request went out through the live Kipps account as a test. | `evidence/templates.json` (8 APPROVED), `evidence/templates/send-20261218.json` |
| 2:36.1 | Kipps flow `nod-manager-no-answer`, then the n8n canvas | The same ladder is saved as a flow in the Kipps flow builder, and exported as an n8n workflow that uses the Kipps node. | `evidence/flow/nod-manager-no-answer.json`, `n8n/` |
| 2:45.7 | Home page, Save: the guest's Kipps contact fields | Every guest is saved as a Kipps contact with seven custom fields and a stage. That write was made on the live Kipps account, for a fictional guest. | `evidence/contacts/live-20261217.json`, `evidence/contacts/live-20261217-stage.json` |
| 2:55.1 | `/board`, then `/settings` | The front desk board shows what waits for a manager and what was decided. Every rule lives in a config file, so the hotel changes a rule without touching code. | `config/`, `/settings` |
| 3:05.7 | 47 / 47 with the five languages, 17 of 17 escalations | All 47 offline guest scenarios pass, in English, Hindi, Hinglish, Malay and Tamil. All 17 that must reach a manager do. | `evidence/suite/offline-202612191819.json` |
| 3:16.5 | Real chat lr-15 (error reply) and lr-16 (night pickup sent up), the last messages, then "How Nod uses Kipps, and what is live" | What is not live yet is written down. In the second WhatsApp run, eighteen of twenty test messages called the right function, and three of the five planned escalations reached the manager. No phone has rung for the voice call: that needs a voice number, which is a purchase. | `evidence/live/20261219.json`, `docs/LIMITS.md`, `evidence/voice/20261219-x6.json` |
| 3:33.2 | `/try`: send a guest message | To try it, open the site, send a guest message and play the manager. In judge mode the ladder runs on a fast clock: one minute takes six seconds. | `config/nod.json` `fast_clock` |
| 3:43.5 | End card: logo, URL, event and track | Nod. Try it at nod.sasateguh.com. | — |

## Live WhatsApp chat

The `buka`, `nod` and `jujur` scenes show the second live run (`evidence/live/20261219.json`). The crops come from the run's
WhatsApp Web captures, which stay outside git because they show the tester's own chat list:
`python3 scripts/video-chat-crop.py <frames dir>` writes them to `video/work/ui`. The reply time is not narrated: only 5 of
20 replies could be timed.

## Thumbnail

Upload `video/thumbnail.jpg` with the video (YouTube Studio, video details, Thumbnail). It is rendered from the hosted home page
by `npm run video:thumbnail` ([D47](../02-DECISIONS.md)); `video/thumbnail.json` says which commit it came from. Render it again
after the home hero or its title changes, and after upload check the plain `i.ytimg.com/vi/<id>/maxresdefault.jpg` URL shows it.
