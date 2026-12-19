# Submission form draft

The answers for the Kipps.AI Developer Hackathon Season 2 submission form (Google Form), ready to paste. Every claim below has a
file behind it in this repository; a sentence that could not be backed was left out rather than softened. Update this file when
the evidence changes (for example after the templates are approved), not the form directly.
After each change, `npm run submission:snapshot` records the answers, the files' hashes and the links in `evidence/submission/`.

| Form field | Answer |
|---|---|
| Email | The address used to register (kept outside this repository) |
| College Name and branch | From the registration record (kept outside this repository) |
| Current Semester? (If already graduated, put N/A) | From the registration record (kept outside this repository) |
| Problem | [Problem](#problem) below |
| How you used Kipps to solve the problem | [How you used Kipps](#how-you-used-kipps) below |
| Youtube Video link (max 5 minutes) | Added when the walkthrough video is published |
| Public Github Repo link | This repository's GitHub address, once it is public |

## Problem

<!-- problem start -->
Room 12 of a small heritage hotel in Udaipur. It is 11 at night and the AC has stopped. The guest writes on WhatsApp: "AC kharab hai, room badal do." The night staff can't move a guest to a better room or give money back. Only the manager can say yes to that, and the manager is asleep. So the guest waits, and the hotel hears about it the next morning in a review.

Most guest messages are easier. Checkout time or the Wi-Fi password can be answered straight from the house rules, at any hour, in the guest's own language. The hard part is the few requests that really need a person. A bot that sends everything to the manager wakes them up for nothing. A bot that sends nothing leaves the guest stuck.

I built Nod for that night. It settles on WhatsApp what the house rules already allow. It asks the manager only for the one yes, with the whole conversation attached. The guest is kept told while they wait. The hotel in my demo is fictional. The Kipps agent and the WhatsApp number behind it are real.
<!-- problem end -->

## How you used Kipps

<!-- kipps start -->
Nod runs on a Kipps WhatsApp agent called Nod Desk, connected to a real WhatsApp Business number. The agent talks to guests in their language. It never makes up a policy. It calls my server through 9 API functions, and the server answers from the hotel's rules.

Save. When a guest gives a booking code, lookup_booking finds the stay and my server writes the guest to Kipps Contacts through the Contacts API. Each guest gets seven custom fields (booking code, room, language, last request, request status, CSAT and stage) and an outcome tag. The stage field moves on every step, from new to waiting_manager to decided to closed.

Action. request_action sends the request to a rules engine on my server. The engine either settles it from the rules or sends it up. When a detail is missing, it asks for it first. In my offline suite of 46 guest conversations in English, Hindi, Hinglish, Malay and Tamil, it got all 46 right. All 16 that had to reach a manager did, and none of the others went up by mistake.

Escalation. The duty manager gets a card with the guest's own words, the room, what the rules allow and the choices. One tap on a signed, one-time link decides it. The guest gets the answer from the agent as soon as they write again. If nobody answers, the server works down a ladder. After 5 minutes the manager gets a reminder. At 10 the backup manager is asked and the guest gets an update. At 30 the request closes.

Follow-up. Ten minutes after a request closes, the guest gets a 1 to 5 rating question. Thirty minutes after a room change or repair, the guest is asked if it fixed the problem. A "no" reopens the request with the manager.

Kipps parts in use: the WhatsApp agent, API functions, the built-in Assign to Human Agent and Tag Contact, a Knowledge Base with the house rules, the Contacts API with custom fields and tags, and WhatsApp templates. Meta has approved four of my eight templates: the rating and fix-check questions in English and Hindi. The manager card is still in review, so for now a manager who writes "cards" to the bot gets the waiting requests with their links. The follow-up ladder also ships as an n8n workflow built on the official Kipps node.

On 19 December I sent 20 scripted guest messages to the bot on WhatsApp. The agent made the right function call for 18 of them, and 3 of the 5 requests that needed a manager reached one.
<!-- kipps end -->

## Where each claim is backed

| Claim | File |
|---|---|
| Kipps agent on a real WhatsApp number | `evidence/whatsapp.json`, `evidence/templates.json` (`number_on_agent`) |
| 9 API functions on the live agent; Assign to Human Agent and Tag Contact | `evidence/templates.json` (`functions_present`, `built_in`), `kipps/functions.json` |
| Knowledge Base with the house rules | `evidence/kipps-apply/README.md` (step 4), `kipps/knowledge/` |
| Seven custom fields and an outcome tag; stage moves new → waiting_manager → decided → closed | `config/nod.json` (`kipps.contacts.fields`), `evidence/contacts/live-20261217.json`, `evidence/contacts/live-20261217-stage.json` |
| 46 of 46 offline, five languages; 16 of 16 escalated; 0 wrong | `evidence/suite/offline-202612180033.json` |
| Ladder at 5, 10 and 30 minutes | `config/nod.json` (`sla.ladder`), `src/escalation/` |
| Rating 10 minutes after close; fix check 30 minutes after a room change or repair; a "no" reopens | `config/nod.json` (`csat`, `fix_check`), `src/csat/`, `src/fixcheck/` |
| Four of eight templates approved (rating and fix check, English and Hindi) | `evidence/templates.json`, one approved send in `evidence/templates/send-20261218.json` |
| "cards" returns the waiting requests (tested offline, not yet from a phone) | `tests/unit/manager-inbox.test.ts`, `docs/LIMITS.md` |
| n8n workflow on the official Kipps node | `n8n/nod-follow-up.json`, `evidence/n8n/node-types.json` |
| Second live run, 19 December: 18 of 20 right function calls; 3 of 5 requests that needed a manager reached one | `evidence/live/20261219.json`, `evidence/live/20261219-sends.json`, `docs/LIMITS.md` |
