# Submission form draft

The answers for the Kipps.AI Developer Hackathon Season 2 submission form (Google Form), ready to paste. Every claim below has a
file behind it in this repository; a sentence that could not be backed was dropped rather than softened. Update this file when
the evidence changes (for example after a live run), not the form directly.
After each change, `npm run submission:snapshot` records the answers, the files' hashes and the links in `evidence/submission/`.

| Form field | Answer |
|---|---|
| Email | The address used to register (kept outside this repository) |
| College Name and branch | From the registration record (kept outside this repository) |
| Current Semester? (If already graduated, put N/A) | From the registration record (kept outside this repository) |
| Problem | [Problem](#problem) below |
| How you used Kipps to solve the problem | [How you used Kipps](#how-you-used-kipps) below |
| Youtube Video link (max 5 minutes) | https://youtu.be/k-1_duaHwZA (3:19, unlisted) |
| Public Github Repo link | https://github.com/aimanmalib/nod |

## Problem

<!-- problem start -->
Room 12 of a small heritage hotel in Udaipur. It is 11 at night and the AC has stopped. The guest writes on WhatsApp: "AC kharab hai, room badal do." The night staff can't move a guest to a better room or give money back. Only the manager can say yes to that, and the manager is asleep. So the guest waits, and the hotel hears about it the next morning in a review. In J.D. Power's 2025 North America hotel study, 12% of stays had a problem, and satisfaction fell from 677 to 460 out of 1,000 when one did.

Most guest messages are easy. Checkout time and the Wi-Fi password are already in the house rules, so they can be answered at any hour in the guest's own language. The hard part is the few requests that need the manager's yes, like a room move or a refund. Send all of them up and the manager is woken for nothing. Send none and the guest is stuck until morning.

I built Nod for that night. It settles on WhatsApp what the house rules already allow. For the rest it asks the duty manager one question on one card, with what the guest asked and the rule that stops the front desk. The guest is told the manager has been asked and roughly how long it will take. The hotel in my demo is fictional. The Kipps agent and the WhatsApp number behind it are real.
<!-- problem end -->

## How you used Kipps

<!-- kipps start -->
On 21 December one late checkout ran end to end. The guest asked on WhatsApp, the house rules said the front desk could not decide it, so it went up to the duty manager. The manager approved it 139 seconds after the ask, the guest's Kipps contact closed with the approval tag, and the guest got the answer in the same WhatsApp chat when they next wrote. You can play both sides at nod.sasateguh.com/try.

Nod runs on a Kipps WhatsApp agent, Nod Desk, on a real business number. It answers in English, Hindi, Hinglish, Malay and Tamil. On 23 December it understood a Hindi voice note. When an answer depends on the booking or the house rules, it calls one of ten API functions on my server.

Save. When a guest gives a booking code, lookup_booking finds the stay and writes seven custom fields to their Kipps contact: booking code, room, language, last request, request status, CSAT and stage. The stage moves from new to waiting_manager to decided to closed, and an outcome tag goes on.

Action. request_action checks the request against the hotel's written rules. A 12:00 checkout when the hotel is not full is inside them, so Nod does it. A refund is outside them, so it goes up. Offline, all 47 test conversations come out right, and only the 17 that need a manager reach one.

Escalation. The duty manager gets one card: what the guest asked, the rule that stops the front desk and a suggested answer. One tap on a one-time signed link decides it. After 5 minutes the manager is reminded. At 10 the backup manager is asked. At 15 the request waits for a Kipps Voice Agent, and at 30 it closes. In judge mode open the link and press Take the call: the agent reads you the request and takes your answer by voice, in the browser. No phone rings.

Follow-up. The decision reply asks for a 1 to 5 rating, and the score goes onto the contact. Thirty minutes after a room change, Nod asks if the problem is fixed. A "no" reopens the request.

On 23 December I sent the 20 scripted messages: 19 right function calls, 1 wrong, and 5 of the 5 planned escalations decided within 5 minutes. Meta still blocks my templates over a billing setting (error 131042), so the card, the reminders and the rating question don't arrive on their own yet.

I sent Kipps a private security report on 22 December. The 16 platform issues I hit are in docs/KIPPS-FEEDBACK.md.
<!-- kipps end -->

When the form is filled, one sentence is added after this answer with the bot number, which this file leaves out (the README has it): «Message <Nod Desk number> with the words judge mode: you play the guest and the duty manager in one chat; the decision link arrives in the reply.» It is counted in the word limit (`config/submission.json` `suffix`, D104).

## Where each claim is backed

| Claim | File |
|---|---|
| 12% of stays had a problem; satisfaction 677 without one, 460 with one, out of 1,000 (hotels in North America, not India) | J.D. Power 2025 North America hotel study, [press release](https://www.hotel-online.com/news/hotel-guests-want-smart-tvs-and-good-hotel-mobile-app-j-d-power-finds) |
| Kipps agent on a real WhatsApp number; replies in English, Hindi, Hinglish, Malay and Tamil | `evidence/whatsapp.json`, `evidence/templates.json` (`number_on_agent`), `evidence/live/20261219-languages.json` (Hindi, Hinglish live), `evidence/live/20261223-tamil.json` (Tamil live), `evidence/suite/offline-202612222051.json` (all five offline), `config/lang/` |
| The rules engine reads the hotel's rules from config; inside them (a 12:00 checkout when tomorrow is under 80% full) Nod acts; outside them (a refund) the request goes up | `config/property.udaipur.json` (`late_checkout`, `refund`), `src/policy/` |
| One Hindi voice note understood on 23 December, sent once with a stock text-to-speech voice | `evidence/live/voice-note-20261223-understood.json`, `docs/LIMITS.md` |
| Ten API functions on the live agent, 5 of them delivered to the server from a chat so far; Assign to Human Agent and Tag Contact | `evidence/templates.json` (`functions_present`, `built_in`), `evidence/live/20261219-function-reach.json`, `kipps/functions.json` |
| Knowledge Base with the house rules | `evidence/kipps-apply/README.md` (step 4), `kipps/knowledge/` |
| Seven custom fields and an outcome tag; stage moves new → waiting_manager → decided → closed | `config/nod.json` (`kipps.contacts.fields`), `evidence/contacts/live-20261217.json`, `evidence/contacts/live-20261217-stage.json` |
| 47 of 47 offline, five languages; 17 of 17 escalated; 0 wrong | `evidence/suite/offline-202612222051.json` |
| Ladder at 5, 10, 15 and 30 minutes | `config/nod.json` (`sla.ladder`), `src/escalation/` |
| Rating by template 10 minutes after close (refused by Meta so far, error 131042); fix check 30 minutes after a room change (also after a repair); a "no" reopens | `config/nod.json` (`csat`, `fix_check`), `src/csat/`, `src/fixcheck/` |
| Eight templates approved by Meta, the manager card (`nod_manager_card_btn_en`, `nod_manager_card_short_en`) among them; one rating and one card send accepted | `evidence/templates.json`, `evidence/templates/send-20261218.json`, `evidence/templates/send-20261219.json` |
| 23 December, the 20 messages on the model the agent runs on now: 19 of 20 right function calls, the other (an 11 am checkout) looked up instead of requested and answered correctly; 5 of 5 planned escalations reached the manager and were decided within 5 minutes, with me as the manager | `evidence/live/20261223-rerun20.json`, `evidence/live/20261223-rerun20-sends.json`, `evidence/live/20261223-rerun20-outcomes.json`, `docs/LIMITS.md` |
| 22 December, the 20 messages again, on another model: 18 of 20 right function calls, the other two answered wrongly without a call; 5 of 5 planned escalations reached the manager | `evidence/live/20261222-rerun20.json`, `evidence/live/20261222-rerun20-sends.json`, `evidence/live/20261222-rerun20-outcomes.json`, `docs/LIMITS.md` |
| 19 December: 18 of 20 right function calls; 3 of 5 planned escalations reached the manager | `evidence/live/20261219.json`, `evidence/live/20261219-sends.json` |
| 21 December: one request ran end to end on WhatsApp: a late checkout was approved from the manager's link 139 s after the ask, and the guest wrote again and got the answer in the same chat 505 s after the ask, without giving a booking code; that guest's Kipps contact closed with the approval tag (`stage` closed, `nod:late_checkout:approved`) | `evidence/live/20261221-w3e11-attempt.json` (`decision`, `guest_answered`, `guest_answer`), `evidence/live/20261221-escalation-complete.json`, `evidence/live/20261221-contact-after.json` |
| Meta refuses to deliver the template messages (error 131042: no billing currency set on the WhatsApp Business account), so the card, the reminders and the rating question don't arrive on their own yet | `evidence/live/20261221-w3e11-attempt.json` (`notice_by_template`), `evidence/live/20261220-w3e8-attempt.json` (`guest_notice`), `docs/LIMITS.md` |
| Signed link that works once; card with the guest's words, the rule and a suggested answer | `src/escalation/card.ts`, `src/escalation/links.ts` |
| 16 platform issues written down | `docs/KIPPS-FEEDBACK.md` |
| A private security report sent to Kipps on 22 December | `evidence/security-report-sent.json` |
| Voice step at 15 minutes; «Take the call» on the decision page, once from a WhatsApp request on 23 December: the voice agent read the room and the request out, a recorded «approve» closed it and the guest was told in the chat; in the browser, no phone rang | `evidence/voice/20261223-browser-call.json`, `config/nod.json` (`sla.ladder`, `kipps.voice`), `docs/LIMITS.md` |
| The reply that tells the guest the decision asks for a 1 to 5 rating; on 23 December the guest's «5» was saved and their Kipps contact reads `csat` 5 | `evidence/live/20261223-judge-first-minutes.json`, `config/nod.json` (`csat.in_chat`) |
| Walk-through of one request as guest and manager | `app/(site)/try/page.tsx`, `tests/e2e/judge-path.spec.ts` |
