# Video script

Length 3:38.2 (limit 5:00). Built with `video/` (see [D45](../02-DECISIONS.md), [D67](../02-DECISIONS.md), [D102](../02-DECISIONS.md),
[D120](../02-DECISIONS.md) and [D130](../02-DECISIONS.md)); the mp4 is not in git. Every frame is a real screen: the hosted product (v1.0.10), the Kipps
dashboard (URLs masked), a diagram in `docs/img`, a rule copied from `config/`, or a real WhatsApp chat from the runs of 19 and
21 December (chat pane only: no number, no name, no link; crops in `video/chat.json`). The label on each chat gives the date of
its run, and says that the hotel, guests and bookings are fictional.

This cut is the fifth version ([D130](../02-DECISIONS.md)): the fourth ([D120](../02-DECISIONS.md)) plus the voice test of 22 December.
It opens with the problem over a real guest message, then the escalation that went all the way round on WhatsApp on 21 December.
The dashboard part is labelled «UI», the server part «Backend». The narration is the same recording as before; six lines are cut
out of longer ones (`scripts/video-trim-line.py`), and no pause reaches 3 seconds. At 3:01 another voice is heard:
the recorded test voice of the voice test (`scripts/video-test-line.py`), a sound of that scene and not narration; the card says so.

The version on YouTube, linked from the README, the form and the site, is still the fourth: https://youtu.be/VI-k20uzGm8 (3:28). The
fifth replaces it after the 20-message re-run is read, so that the numbers on screen are the newest ones.

| Starts | Screen | Narration | Proof |
|---|---|---|---|
| 0:00.3 | Real WhatsApp message, 19 December: «AC kharab hai, room badal do» with its English meaning beside it; then the home page | A chatbot alone either refuses what it is unsure about, or promises what the hotel never agreed to. Nod acts inside the rules and asks a person only for the one yes. | README «The problem», `video/chat.json` (wa-g) |
| 0:12.2 | Real WhatsApp chat, 21 December: «judge mode», «Could I keep the room until 2 pm tomorrow?», «I have asked the duty manager» with the decision link; then the decision page from that link | Keeping the room until two is outside the hotel's rules. So the agent tells the guest the duty manager has been asked, and Nod puts that one question on one card. On the demo site, one tap approves it. | `evidence/live/20261221-w3e11-attempt.json`, `evidence/live/20261221-escalation-complete.json` |
| 0:25.7 | The same decision page: rule, suggestion, APPROVED, what the guest is told; then the chat: «What's happening with my request?» → «The manager approved your request…» | On the card the manager sees the request, what the rules allow, and a suggestion. Approve, and the booking changes and the guest is told. | `evidence/live/20261221-w3e11-attempt.json` (`guest_answered`) |
| 0:33.5 | Card: 4 / 4 function calls reached Nod's server; approved 139 s after the ask; the guest got the answer in the same WhatsApp chat; beside it the tester's Kipps contact after the run (tags, custom fields, stage closed) | Every guest is saved as a Kipps contact with seven custom fields and a stage. | `evidence/live/20261221-w3e11-attempt.json`, `evidence/live/20261221-contact-after.json` |
| 0:39.9 | Name card: logo, one line, URL, "fictional" line | Nod: a WhatsApp front desk for small hotels, built on a Kipps WhatsApp agent. | — |
| 0:46.0 | Kipps dashboard: Nod Desk instructions, functions list | Inside Kipps: the Nod Desk agent, its instructions and knowledge base, and the API functions it calls to look up a booking, act on a request and check its status. | `evidence/kipps-apply/README.md` |
| 0:56.5 | Kipps dashboard: Manage Contact (room, guest_lang, stage) | Manage Contact lets the agent keep the guest's Kipps contact up to date: room, language and the stage of the request. | `evidence/kipps-apply/` |
| 1:03.9 | Kipps inbox, 21 December 21:58 UTC: the guest asks about the request without a code, `guest_context` Success, the answer | When a guest writes again, the agent reads back only the room, the language and the stage from the contact. The booking code stays behind the booking lookup. | `evidence/live/20261221-contact-read.json` |
| 1:13.1 | Kipps dashboard: functions list with Assign to Human Agent | Safety words, or a guest who asks for a person, go to a human at once through the Kipps Assign to Human Agent function. | `kipps/agent.md` rules 6–8, `evidence/kipps-apply/` |
| 1:20.7 | Card: the eight approved templates by name, and that delivery is still refused | Eight WhatsApp templates are approved by Meta: the rating, the fix check and the request notice in English and Hindi, and two for the manager card. | `evidence/templates.json` |
| 1:29.5 | Architecture diagram; then the late-checkout rule as it stands in the hotel's config file | Kipps does the talking. Every action goes to Nod's server: a rules engine reads the hotel's policy from config files, and each request either settles inside the rules or becomes one card for the manager. | `docs/img/architecture.svg`, `config/property.udaipur.json` |
| 1:42.7 | `/board`, then `/settings` | The front desk board shows what waits for a manager and what was decided. Every rule lives in a config file, so the hotel changes a rule without touching code. | `config/`, `/settings` |
| 1:52.4 | Home page, Follow-up ladder (voice step marked «No phone rings») | If the manager stays silent, the follow-up ladder runs: a reminder at five minutes, the backup manager at ten, and the rule's fallback at thirty. Then the guest is asked for a rating. | `config/nod.json` `sla.ladder`, `tests/unit/sla.test.ts`, `tests/unit/csat.test.ts` |
| 2:03.0 | Home page, idea-sheet list: time- and event-based follow-ups | Thirty minutes after an approved room move or repair, Nod asks the guest whether it works now. A no, or a rating of two or less, reopens the request, and the new card shows the first attempt. | `config/nod.json` `fix_check`, `reopen`; `tests/unit/fixcheck.test.ts` |
| 2:14.9 | Kipps flow `nod-manager-no-answer`, then the n8n canvas | The same ladder is saved as a flow in the Kipps flow builder, and exported as an n8n workflow that uses the Kipps node. | `evidence/flow/nod-manager-no-answer.json`, `n8n/` |
| 2:23.0 | Real WhatsApp chat, 19 December (chat pane only): Hindi breakfast answer, Hinglish room change, English and Hindi pickups booked, Malay checkout settled | A real WhatsApp chat with the Nod Desk agent on Kipps, from the second test run. The guest writes in Hindi, Hinglish and Malay, and the agent answers in the same language. A late checkout inside the rules is settled on the spot. | `evidence/live/20261219.json` lr-03 to lr-05, lr-10, lr-11 |
| 2:36.5 | Card: 47 / 47 with the five languages, 17 of 17 escalations | All 47 offline guest scenarios pass, in English, Hindi, Hinglish, Malay and Tamil. All 17 that must reach a manager do. | `evidence/suite/offline-202612191819.json` |
| 2:46.7 | Real WhatsApp chat, 19 December: a Hinglish compensation request and two Malay requests sent to the duty manager | In the second WhatsApp run, eighteen of twenty test messages called the right function, and three of the five planned escalations reached the manager. | `evidence/live/20261219.json`, `docs/LIMITS.md` |
| 2:55.7 | Card: «The manager's yes, by voice», web test call of 22 December, recorded test voice; beside it the real call panel at 11 s | Nod acts inside the rules and asks a person only for the one yes. | `evidence/voice/20261222-web-test.json` |
| 3:01.4 | The same call panel at 15 s: the line plays, the bars move | (recorded test voice) Yes. Approve it, please. | `evidence/voice/web-test-clip.json`, `demo/voice-test/vt-01.ogg` |
| 3:04.1 | The Kipps log of that call: «yes approve it please», `voice_decision` with outcome approved, the agent's reply | No phone has rung for the voice call: that needs a voice number. | `evidence/voice/20261222-web-test.json` |
| 3:09.6 | Card «Not live yet»: templates refused on delivery (error 131042), the guest had to write again, no phone has rung; beside it the Kipps inbox «Delivery Failed» | What is not live yet is written down. | `evidence/live/20261221-w3e11-attempt.json`, `docs/LIMITS.md` |
| 3:14.3 | Home page, «Every submission must show»: state and proof file of each item | The site lists the five things the Kipps idea sheet asks every entry to show, how real each one is today, and the file that proves it. | `messages/en.json` `must`, `data/demo.json` |
| 3:23.0 | `/try`: send a guest message, then the manager's card | To try it, open the site, send a guest message and play the manager. In judge mode the ladder runs on a fast clock: one minute takes six seconds. | `config/nod.json` `fast_clock` |
| 3:32.1 | End card: logo, URL, event and track | Nod. Try it at nod.sasateguh.com. | — |

## Live WhatsApp chat

The WhatsApp chats come from two runs: 19 December (`evidence/live/20261219.json`) and 21 December (`evidence/live/20261221-w3e11-attempt.json`,
and the Kipps inbox of `evidence/live/20261221-contact-read.json`).
The crops come from the runs' WhatsApp Web captures, which stay outside git because they show the tester's own chat list:
`python3 scripts/video-chat-crop.py <frames dir>` writes them to `video/work/ui`. Later runs reused the frame names, so
`video/chat.json` holds the hash and size of the frame each box was measured on, and the script stops on any other file. The
reply time is not narrated: only 5 of 20 replies could be timed.

## Thumbnail

Upload `video/thumbnail.jpg` with the video (YouTube Studio, video details, Thumbnail). It is rendered from the hosted home page
by `npm run video:thumbnail` ([D47](../02-DECISIONS.md)); `video/thumbnail.json` says which commit it came from. Render it again
after the home hero or its title changes, and after upload check the plain `i.ytimg.com/vi/<id>/maxresdefault.jpg` URL shows it.
