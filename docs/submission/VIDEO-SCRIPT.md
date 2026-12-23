# Video script

Length 3:18.6 (target 3:30, limit 5:00). Built with `video/` (see [D45](../02-DECISIONS.md), [D67](../02-DECISIONS.md), [D102](../02-DECISIONS.md),
[D120](../02-DECISIONS.md), [D130](../02-DECISIONS.md), [D149](../02-DECISIONS.md), [D154](../02-DECISIONS.md) and [D158](../02-DECISIONS.md)); the mp4 is not in git. Every frame is a real screen: the hosted
product (v1.0.16), the Kipps dashboard (URLs masked), a diagram in `docs/img`, a rule copied from `config/`, or a real WhatsApp chat
from the sessions of 23 December (chat pane only: no number, no name, no link; crops in `video/chat.json`). The label on each
chat gives the date of its run, and says that the hotel, guests and bookings are fictional.

This cut is the eighth version ([D158](../02-DECISIONS.md)), the one to upload. The dashboard part is labelled «UI», the server part
«Backend». The narration is the same recording as before; seven lines are cut out of longer ones (`scripts/video-trim-line.py`), and no
pause reaches 3 seconds. From 1:57.5 to 2:19.1 two other voices are heard: the Kipps voice agent, recorded during the browser call of 23
December, and the recorded test voice that was the manager's microphone (`video/panggilan.json`, `scripts/video-call-audio.py`). They
are sounds of that scene, not narration. The card says the manager is a recorded voice and that pauses are shortened.

The version on YouTube, linked from the README, the form and the site, is still the fourth: https://youtu.be/VI-k20uzGm8 (3:28).

| Starts | Screen | Narration | Proof |
|---|---|---|---|
| 0:00.3 | Real WhatsApp message, 23 December: «Can I check out at 15:00 tomorrow?» beside «Who is allowed to say yes?»; then the home page | A chatbot alone either refuses what it is unsure about, or promises what the hotel never agreed to. Nod acts inside the rules and asks a person only for the one yes. | README «The problem», `video/chat.json` (wa-g) |
| 0:12.2 | Real WhatsApp chat, 23 December: the question, «I have asked the duty manager», the decision link (blurred); then the decision page from that link | So the agent tells the guest the duty manager has been asked, and Nod puts that one question on one card. | `evidence/live/20261223-judge-first-minutes.json` |
| 0:19.6 | The same decision page: what the guest wrote, the rule; then APPROVED and what the guest is told; then the chat: «Any news on my late checkout?» → «The manager approved it…» | On the card the manager sees the request, what the rules allow, and a suggestion. Approve, and the booking changes and the guest is told. | `evidence/live/20261223-judge-first-minutes.json` (`guest_told_it_was_approved`) |
| 0:28.8 | Card: 5 / 5 agent calls reached Nod's server; approved 55 s after the ask; the guest asked again and got the answer in the same WhatsApp chat; rating of 5 saved. Beside it the tester's Kipps contact as it was on 21 December, before any rating | Every guest is saved as a Kipps contact with seven custom fields and a stage. | `evidence/live/20261223-judge-first-minutes.json` (it also records that the room move in that session went to the manager by mistake), `evidence/live/20261221-contact-after.json` |
| 0:35.2 | Name card: logo, one line, URL, "fictional" line | Nod: a WhatsApp front desk for small hotels, built on a Kipps WhatsApp agent. | — |
| 0:41.2 | Kipps dashboard: Nod Desk instructions, functions list | Inside Kipps: the Nod Desk agent, its instructions and knowledge base, and the API functions it calls to look up a booking, act on a request and check its status. | `evidence/kipps-apply/README.md` |
| 0:51.8 | Kipps dashboard: Manage Contact (room, guest_lang, stage) | Manage Contact lets the agent keep the guest's Kipps contact up to date: room, language and the stage of the request. | `evidence/kipps-apply/` |
| 0:59.2 | Kipps dashboard: functions list with Assign to Human Agent | Safety words, or a guest who asks for a person, go to a human at once through the Kipps Assign to Human Agent function. | `kipps/agent.md` rules 6–8, `evidence/kipps-apply/` |
| 1:06.8 | Architecture diagram; then the late-checkout rule as it stands in the hotel's config file | Kipps does the talking. Every action goes to Nod's server: a rules engine reads the hotel's policy from config files, and each request either settles inside the rules or becomes one card for the manager. | `docs/img/architecture.svg`, `config/property.udaipur.json` |
| 1:20.0 | `/board`, then `/settings` | The front desk board shows what waits for a manager and what was decided. Every rule lives in a config file, so the hotel changes a rule without touching code. | `config/`, `/settings` |
| 1:29.7 | Home page, Follow-up ladder (voice step marked «No phone rings»); at «Then the guest is asked», the real chat of 23 December: the approval and «How did we do? Reply 1 to 5.» | If the manager stays silent, the follow-up ladder runs: a reminder at five minutes, the backup manager at ten, and the rule's fallback at thirty. Then the guest is asked for a rating. | `config/nod.json` `sla.ladder`, `tests/unit/sla.test.ts`, `evidence/live/20261223-judge-first-minutes.json` (the guest asked for news first, then rated 5) |
| 1:40.4 | Home page, idea-sheet list: time- and event-based follow-ups | Thirty minutes after an approved room move or repair, Nod asks the guest whether it works now. A no, or a rating of two or less, reopens the request, and the new card shows the first attempt. | `config/nod.json` `fix_check`, `reopen`; `tests/unit/fixcheck.test.ts` |
| 1:52.2 | Card: «The manager's yes, by voice», browser call of 23 December, recorded test voice, pauses shortened; beside it the decision page the call started from | Nod acts inside the rules and asks a person only for the one yes. | `evidence/voice/20261223-browser-call.json` |
| 1:57.5 | The same page during the call: «Answer by voice» and the Kipps call widget; after the spoken answer, APPROVED and «Decided by you on the call» | (the Kipps voice agent) Hello, this is Nod from the front desk. The guest in room 101 asks: Late checkout at 15:00 tomorrow. Do you approve it, decline it, or take it over? (recorded test voice) Yes. Approve it, please. (agent) Thank you. Recorded: approve. Nod tells the guest now. | `evidence/voice/20261223-browser-call.json` (`transcript`), `video/panggilan.json`, `evidence/voice/web-test-clip.json` |
| 2:20.4 | Real WhatsApp chat, after the call: «Any news on my late checkout?» → «The manager approved it…» | No phone has rung for the voice call: that needs a voice number. | `evidence/voice/20261223-browser-call.json` (`ask`) |
| 2:25.8 | Real WhatsApp chat, 23 December: a Hindi breakfast question, a Hinglish «AC kharab hai, room badal do» settled with room 101, a Malay checkout question; then a Tamil late checkout sent to the duty manager (link blurred) | Guests write in Hindi, Hinglish, English, Malay or Tamil, and the agent answers in the same language. | `evidence/live/20261223-rerun20.json` lr-03 to lr-05, `evidence/live/20261223-tamil.json` ta-02 |
| 2:33.9 | Card: 47 / 47 with the five languages, 17 of 17 escalations | All 47 offline guest scenarios pass, in English, Hindi, Hinglish, Malay and Tamil. All 17 that must reach a manager do. | `evidence/suite/offline-202612222051.json` |
| 2:45.2 | Card: 19 / 20 on 23 December, all 5 planned escalations decided within 5 minutes (we played the manager), 3 of 3 Tamil messages, 1 miss | Test messages called the right function. | `evidence/live/20261223-rerun20.json`, `evidence/live/20261223-rerun20-outcomes.json`, `evidence/live/20261223-tamil.json` |
| 2:50.0 | Card «Not live yet»: templates refused on delivery (error 131042), the guest hears the decision by writing again, the WhatsApp alert to the manager did not arrive, no phone has rung; beside it the Kipps inbox «Delivery Failed» | What is not live yet is written down. | `evidence/live/20261221-w3e11-attempt.json`, `evidence/live/20261223-alert-no-arrival.json`, `docs/LIMITS.md` |
| 2:54.8 | Home page, «Every submission must show»: state and proof file of each item | The site lists the five things the Kipps idea sheet asks every entry to show, how real each one is today, and the file that proves it. | `messages/en.json` `must`, `data/demo.json` |
| 3:03.5 | `/try`: send a guest message, then the manager's card | To try it, open the site, send a guest message and play the manager. In judge mode the ladder runs on a fast clock: one minute takes six seconds. | `config/nod.json` `fast_clock` |
| 3:12.6 | End card: logo, URL, event and track | Nod. Try it at nod.sasateguh.com. | — |

## Live WhatsApp chat

Every WhatsApp chat is from 23 December: the first minutes (`evidence/live/20261223-judge-first-minutes.json`), the browser call
(`evidence/voice/20261223-browser-call.json`) and the 20 messages with their Tamil ones.
The crops come from WhatsApp Web captures, which stay outside git because they show the tester's own chat list:
`python3 scripts/video-chat-crop.py <frames dir>` writes them to `video/work/ui`. `video/chat.json` holds the hash and size of the
frame each box was measured on, and the script stops on any other file. The recording of the call stays outside git in the same folder.

## Thumbnail

Upload `video/thumbnail.jpg` with the video (YouTube Studio, video details, Thumbnail). It is rendered from the hosted home page
by `npm run video:thumbnail` ([D47](../02-DECISIONS.md)); `video/thumbnail.json` says which commit it came from. Render it again
after the home hero or its title changes, and after upload check the plain `i.ytimg.com/vi/<id>/maxresdefault.jpg` URL shows it.
