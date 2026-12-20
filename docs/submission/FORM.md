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
| Youtube Video link (max 5 minutes) | https://youtu.be/KEORZb2CeD0 (3:52, unlisted) |
| Public Github Repo link | This repository's GitHub address, once it is public |

## Problem

<!-- problem start -->
Room 12 of a small heritage hotel in Udaipur. It is 11 at night and the AC has stopped. The guest writes on WhatsApp: "AC kharab hai, room badal do." The night staff can't move a guest to a better room or give money back. Only the manager can say yes to that, and the manager is asleep. So the guest waits, and the hotel hears about it the next morning in a review.

Most guest messages are easy. Checkout time and the Wi-Fi password are already in the house rules, so they can be answered at any hour in the guest's own language. The hard part is the few requests that need the manager's yes, like a room move or a refund. Send all of them up and the manager is woken for nothing. Send none and the guest is stuck until morning.

I built Nod for that night. It settles on WhatsApp what the house rules already allow. For the rest it asks the duty manager one question on one card, with what the guest asked and the rule that stops the front desk. The guest is told that the manager has been asked and roughly how long it will take. The hotel in my demo is fictional. The Kipps agent and the WhatsApp number behind it are real.
<!-- problem end -->

## How you used Kipps

<!-- kipps start -->
Nod runs on a Kipps WhatsApp agent called Nod Desk, connected to a real WhatsApp Business number. The agent talks to guests in their language and never makes up a policy. When an answer depends on the booking or the rules, it calls an API function on my server, which answers from the hotel's rules in config files.

Save. When a guest gives a booking code, lookup_booking finds the stay and my server saves the guest through the Kipps Contacts API. Each guest gets seven custom fields (booking code, room, language, last request, request status, CSAT and stage) and an outcome tag. The stage moves on every step, from new to waiting_manager to decided to closed.

Action. request_action sends the request to a rules engine on my server. The engine either settles it from the rules or sends it up. In my offline suite of 47 guest conversations in English, Hindi, Hinglish, Malay and Tamil, all 47 come out right. All 17 that must reach a manager do, and none of the others go up by mistake.

Escalation. The duty manager gets a WhatsApp message with a signed link that works once. It opens one card with what the guest asked, what was tried, the rule and a suggested answer, and one tap decides it. If nobody answers, the server works down a ladder. After 5 minutes the manager gets a reminder. At 10 the backup manager is asked and the guest gets an update. At 30 the request closes.

Follow-up. Ten minutes after a request closes, the guest gets a 1 to 5 rating question. Thirty minutes after a room change or a repair, the guest is asked if it fixed the problem, and a "no" reopens the request.

Kipps parts in use: the WhatsApp agent, API functions, the built-in Assign to Human Agent and Tag Contact, a Knowledge Base with the house rules, the Contacts API with custom fields and tags, and eight WhatsApp templates that Meta approved. The follow-up ladder also ships as an n8n workflow on the official Kipps node. I wrote down the 14 platform issues I hit in docs/KIPPS-FEEDBACK.md.

On 19 December I sent 20 scripted guest messages to the bot on WhatsApp. The agent made the right function call for 18 of them, and 3 of the 5 requests that needed a manager reached one. After a fix I asked four of them again on 20 December, and all four made the right call. In that run the manager decided an open request from a link the bot sent back in WhatsApp. The guest was not told the answer yet. You can play both the guest and the manager at nod.sasateguh.com/try.
<!-- kipps end -->

## Where each claim is backed

| Claim | File |
|---|---|
| Kipps agent on a real WhatsApp number | `evidence/whatsapp.json`, `evidence/templates.json` (`number_on_agent`) |
| 10 API functions on the live agent, 5 of them delivered to the server from a chat so far; Assign to Human Agent and Tag Contact | `evidence/templates.json` (`functions_present`, `built_in`), `evidence/live/20261219-function-reach.json`, `kipps/functions.json` |
| Knowledge Base with the house rules | `evidence/kipps-apply/README.md` (step 4), `kipps/knowledge/` |
| Seven custom fields and an outcome tag; stage moves new → waiting_manager → decided → closed | `config/nod.json` (`kipps.contacts.fields`), `evidence/contacts/live-20261217.json`, `evidence/contacts/live-20261217-stage.json` |
| 47 of 47 offline, five languages; 17 of 17 escalated; 0 wrong | `evidence/suite/offline-202612191819.json` |
| Ladder at 5, 10 and 30 minutes | `config/nod.json` (`sla.ladder`), `src/escalation/` |
| Rating 10 minutes after close; fix check 30 minutes after a room change or repair; a "no" reopens | `config/nod.json` (`csat`, `fix_check`), `src/csat/`, `src/fixcheck/` |
| Eight templates approved by Meta, the manager card (`nod_manager_card_btn_en`, `nod_manager_card_short_en`) among them; one rating and one card send accepted | `evidence/templates.json`, `evidence/templates/send-20261218.json`, `evidence/templates/send-20261219.json` |
| n8n workflow on the official Kipps node | `n8n/nod-follow-up.json`, `evidence/n8n/node-types.json` |
| Second live run, 19 December: 18 of 20 right function calls; 3 of 5 requests that needed a manager reached one | `evidence/live/20261219.json`, `evidence/live/20261219-sends.json`, `docs/LIMITS.md` |
| Four of those messages asked again after a fix, 20 December: 4 of 4 right function calls (counted apart from the 20) | `evidence/live/20261220-rerun.json`, `evidence/live/20261220-sends.json` |
| In that run the manager decided an open request from a WhatsApp link; the guest was not told the answer yet | `evidence/live/20261220-w3e7-attempt.json`, `evidence/live/20261220-w3e8-attempt.json`, `evidence/live/20261220-escalation-w3e8.json`, `docs/LIMITS.md` |
| Signed link that works once; card with the guest's words, what was tried, the rule and a suggested answer | `src/escalation/card.ts`, `src/escalation/links.ts` |
| 14 platform issues written down | `docs/KIPPS-FEEDBACK.md` |
| Walk-through of one request as guest and manager | `app/(site)/try/page.tsx`, `tests/e2e/judge-path.spec.ts` |
