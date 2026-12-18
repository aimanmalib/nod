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
Many small hotels in India answer guests on one WhatsApp number, often the manager's own phone. A guest writes at 11 pm: "AC kharab hai, room badal do". The night staff can't approve a room move or a refund, so the guest waits until the manager wakes up and scrolls the whole chat to work out what happened.

Most guest messages never needed the manager. The hotel's own rules already decide a later checkout or an airport pickup. The few that do need a person arrive as a long chat with no summary and no deadline, and nobody tells the guest what is going on.

Nod is a WhatsApp front desk for a small hotel. I built it around a made-up heritage hotel in Udaipur. It answers what the hotel's rules allow, in the guest's language (Hindi, Hinglish, English, Malay or Tamil). Everything else goes to the duty manager as one short card with a decision link and a clock. If the manager doesn't answer in 5 minutes, Nod reminds them. At 10 minutes it asks the backup manager and tells the guest what is happening.
<!-- problem end -->

## How you used Kipps

<!-- kipps start -->
The guest only talks to one Kipps WhatsApp agent, "Nod Desk". My server sits behind its function calls and makes the decisions; it never starts a conversation with a guest.

1. Agent: the instructions and the hotel knowledge base live as files in the repo (kipps/agent.md, kipps/knowledge/). I applied them in the Kipps dashboard and read them back.

2. API Functions: lookup_booking, answer_lookup, request_action, check_status and judge_mode are set on the agent and call my hosted server. request_action returns auto_done, needs_info, sent_to_manager or refused, so the agent can't say something is done unless the server did it.

3. Save: when a guest gives a booking code, the server saves them as a Kipps contact through the Contacts API, with six custom fields (booking code, room, language, last request, request status, rating). Every status change updates the same contact and keeps its existing tags. This ran live in my own organisation with a fictional number.

4. Action: requests inside the rules (a later checkout when the hotel isn't full, an airport pickup, a fee waived once) are done on the spot. Anything else goes to the duty manager as one WhatsApp card sent with Kipps send-template: who asks, what they want, what was tried, the rule, a suggestion, and a signed link to Approve or Decline. Safety words or "I want a person" go to Assign to Human Agent.

5. Follow-up: if the manager stays quiet, the server reminds them at 5 minutes, asks the backup manager and updates the guest at 10, and closes the request with the rule's fallback at 30. When a request closes, the guest is asked for a rating from 1 to 5, saved on their contact. After an approved fix it asks whether it works; a No or a low rating reopens the request (tested offline). The same ladder also ships as an n8n flow file that sends through the Kipps API.

Against the idea sheet's must-show list: a contact with fields and tags (live), book and quote actions, time- and event-based follow-ups, a stage change on the contact (live), and a voice fallback built but switched off.

The rules, prices, minutes and every sentence the server sends live in config/, so a hotel can change Nod without touching code. Offline, against a fake Kipps, 46 of 46 guest conversations pass: all 16 that need a manager are escalated and none of the 24 it should settle alone are.

The agent's WhatsApp number is connected. Not live yet: the message templates aren't approved, so the card, the reminders and the rating have only run against a fake Kipps, and in the one live run on WhatsApp (18 December, 20 scripted guest messages) the agent made the right function call for 12 and none of the 5 escalations reached a manager. The cause, the agent skipping judge mode, is fixed on the server; the rerun is pending.
<!-- kipps end -->

## Where each claim is backed

| Claim | File |
|---|---|
| Agent applied and read back; five functions set | `evidence/kipps-apply/README.md` |
| Function server | `app/api/kipps/`, `kipps/functions.json` |
| Contacts written live with a fictional number | `evidence/contacts/live-20261217.json` |
| Manager card, signed link, follow-up ladder, rating | `src/escalation/`, `src/csat/`, `app/d/`, tests in `tests/` |
| n8n flow | `n8n/nod-follow-up.json`, `n8n/README.md` |
| 46 of 46, 16 escalated, 0 wrong | `evidence/suite/offline-202612180033.json` |
| WhatsApp number connected | `evidence/whatsapp.json` |
| Eight templates pending review, none approved | `evidence/templates.json` |
| What is not live | `docs/LIMITS.md` |
