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
| Youtube Video link (max 5 minutes) | https://youtu.be/VI-k20uzGm8 (3:28, unlisted) |
| Public Github Repo link | This repository's GitHub address, once it is public |

## Problem

<!-- problem start -->
Room 12 of a small heritage hotel in Udaipur. It is 11 at night and the AC has stopped. The guest writes on WhatsApp: "AC kharab hai, room badal do." The night staff can't move a guest to a better room or give money back. Only the manager can say yes to that, and the manager is asleep. So the guest waits, and the hotel hears about it the next morning in a review. In J.D. Power's 2025 North America hotel study, 12% of stays had a problem, and satisfaction fell from 677 to 460 out of 1,000 when one did.

Most guest messages are easy. Checkout time and the Wi-Fi password are already in the house rules, so they can be answered at any hour in the guest's own language. The hard part is the few requests that need the manager's yes, like a room move or a refund. Send all of them up and the manager is woken for nothing. Send none and the guest is stuck until morning.

I built Nod for that night. It settles on WhatsApp what the house rules already allow. For the rest it asks the duty manager one question on one card, with what the guest asked and the rule that stops the front desk. The guest is told the manager has been asked and roughly how long it will take. The hotel in my demo is fictional. The Kipps agent and the WhatsApp number behind it are real.
<!-- problem end -->

## How you used Kipps

<!-- kipps start -->
Nod runs on a Kipps agent, Nod Desk, on a real WhatsApp Business number. It answers guests in English, Hindi, Hinglish, Malay and Tamil. When an answer depends on the booking or the house rules, it calls one of ten API functions on my server.

Save. When a guest gives a booking code, lookup_booking finds the stay and saves the guest in Kipps Contacts: seven custom fields (booking code, room, language, last request, request status, CSAT and stage) and an outcome tag. The stage moves from new to waiting_manager to decided to closed.

Action. request_action runs the request through a rules engine that reads the hotel's rules from config. Inside the rules, like a 12:00 checkout when the hotel is not full, Nod acts. Outside them, the request goes up. In my offline suite all 47 guest conversations come out right, and only the 17 that must reach a manager do.

Escalation. The duty manager gets one card: what the guest asked, the rule that stops the front desk and a suggested answer. A signed link that works once decides it with one tap. If nobody answers, the manager gets a reminder after 5 minutes and the backup manager is asked at 10. At 15 the request waits for a Kipps Voice Agent, and at 30 it closes. On 22 December, in a web test call, a recorded voice said approve and the agent closed the request; no phone rang.

Follow-up. Ten minutes after a request closes, the guest gets a 1 to 5 rating question. Thirty minutes after a room change, Nod asks if the problem is fixed. A "no" reopens the request.

I use a Knowledge Base with the house rules, Tag Contact, Assign to Human Agent and eight templates Meta approved. I sent Kipps a private security report on 22 December; the 16 platform issues I hit are in docs/KIPPS-FEEDBACK.md.

On 22 December I sent 20 scripted guest messages on WhatsApp. The agent made the right function call for 18, and answered the other two wrongly without one. All 5 planned escalations reached the manager. On 21 December one late checkout ran end to end. The manager approved it 139 seconds after the ask, the guest's Kipps contact closed with the approval tag, and the guest got the answer in the same WhatsApp chat when they next wrote. Meta still refuses my template messages (error 131042, a billing setting), so the card, the reminders and the rating question don't arrive on their own yet. You can play both sides at nod.sasateguh.com/try.
<!-- kipps end -->

When the form is filled, one sentence is added after this answer with the bot number, which stays out of the repo: «Message <Nod Desk number> with the words judge mode: you play the guest and the duty manager in one chat; the decision link arrives in the reply.» It is counted in the word limit (`config/submission.json` `suffix`, D104).

## Where each claim is backed

| Claim | File |
|---|---|
| 12% of stays had a problem; satisfaction 677 without one, 460 with one, out of 1,000 (hotels in North America, not India) | J.D. Power 2025 North America hotel study, [press release](https://www.hotel-online.com/news/hotel-guests-want-smart-tvs-and-good-hotel-mobile-app-j-d-power-finds) |
| Kipps agent on a real WhatsApp number; replies in English, Hindi, Hinglish, Malay and Tamil | `evidence/whatsapp.json`, `evidence/templates.json` (`number_on_agent`), `evidence/live/20261219-languages.json` (Hindi, Hinglish live), `evidence/suite/offline-202612191819.json` (all five offline), `config/lang/` |
| The rules engine reads the hotel's rules from config; inside them (a 12:00 checkout when tomorrow is under 80% full) Nod acts; outside them the request goes up | `config/property.udaipur.json` (`late_checkout`), `src/policy/` |
| Ten API functions on the live agent, 5 of them delivered to the server from a chat so far; Assign to Human Agent and Tag Contact | `evidence/templates.json` (`functions_present`, `built_in`), `evidence/live/20261219-function-reach.json`, `kipps/functions.json` |
| Knowledge Base with the house rules | `evidence/kipps-apply/README.md` (step 4), `kipps/knowledge/` |
| Seven custom fields and an outcome tag; stage moves new → waiting_manager → decided → closed | `config/nod.json` (`kipps.contacts.fields`), `evidence/contacts/live-20261217.json`, `evidence/contacts/live-20261217-stage.json` |
| 47 of 47 offline, five languages; 17 of 17 escalated; 0 wrong | `evidence/suite/offline-202612191819.json` |
| Ladder at 5, 10, 15 and 30 minutes | `config/nod.json` (`sla.ladder`), `src/escalation/` |
| Rating 10 minutes after close; fix check 30 minutes after a room change (also after a repair); a "no" reopens | `config/nod.json` (`csat`, `fix_check`), `src/csat/`, `src/fixcheck/` |
| Eight templates approved by Meta, the manager card (`nod_manager_card_btn_en`, `nod_manager_card_short_en`) among them; one rating and one card send accepted | `evidence/templates.json`, `evidence/templates/send-20261218.json`, `evidence/templates/send-20261219.json` |
| 22 December, the 20 messages again: 18 of 20 right function calls, the other two answered wrongly without a call; 5 of 5 planned escalations reached the manager | `evidence/live/20261222-rerun20.json`, `evidence/live/20261222-rerun20-sends.json`, `evidence/live/20261222-rerun20-outcomes.json`, `docs/LIMITS.md` |
| 19 December: 18 of 20 right function calls; 3 of 5 planned escalations reached the manager | `evidence/live/20261219.json`, `evidence/live/20261219-sends.json` |
| 21 December: one request ran end to end on WhatsApp: a late checkout was approved from the manager's link 139 s after the ask, and the guest got the answer in the same chat 505 s after the ask, without giving a booking code; that guest's Kipps contact closed with the approval tag (`stage` closed, `nod:late_checkout:approved`) | `evidence/live/20261221-w3e11-attempt.json` (`decision`, `guest_answered`, `guest_answer`), `evidence/live/20261221-escalation-complete.json`, `evidence/live/20261221-contact-after.json` |
| Meta refuses to deliver the template messages (error 131042: no billing currency set on the WhatsApp Business account), so the card, the reminders and the rating question don't arrive on their own yet | `evidence/live/20261221-w3e11-attempt.json` (`notice_by_template`), `evidence/live/20261220-w3e8-attempt.json` (`guest_notice`), `docs/LIMITS.md` |
| Signed link that works once; card with the guest's words, the rule and a suggested answer | `src/escalation/card.ts`, `src/escalation/links.ts` |
| 16 platform issues written down | `docs/KIPPS-FEEDBACK.md` |
| A private security report sent to Kipps on 22 December | `evidence/security-report-sent.json` |
| Voice step at 15 minutes; one web test call on 22 December: a recorded «approve» closed the waiting request; no phone rang | `evidence/voice/20261222-web-test.json`, `config/nod.json` (`sla.ladder`, `kipps.voice`), `docs/LIMITS.md` |
| Walk-through of one request as guest and manager | `app/(site)/try/page.tsx`, `tests/e2e/judge-path.spec.ts` |
