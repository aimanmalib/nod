# Judge guide

Where each judging criterion is answered, what to open, and how to check it yourself. Everything here works without an
account, a key or a phone number. The hotel, its guests and their bookings are fictional.

## Five minutes

| Minute | Do this | What you should see |
|---|---|---|
| 1 | Open [nod.sasateguh.com/stage](https://nod.sasateguh.com/stage), story «Manager says yes», press **Play** | A Hinglish guest asks to change rooms; the rules cannot settle it; the manager's card appears; one tap; the guest is told in Hinglish; the board counts it |
| 2 | Same page, story «Rules cover it» | The request is settled by the hotel's rules; the manager's phone stays quiet |
| 3 | Same page, story «Nobody answers» | A Malay guest asks for a refund; the manager is reminded, the backup is paged, and the guest is told the request stays open until office hours, the fallback the refund rule names |
| 4 | Open [/try](https://nod.sasateguh.com/try) and play the manager | You approve or decline; the reply the guest gets changes with your decision |
| 5 | Open [/settings](https://nod.sasateguh.com/settings) | The rules, ladder minutes and texts that drive all of the above, read from `config/` |

[/board](https://nod.sasateguh.com/board) is the live desk itself: anything sent to the server's functions (judge mode on
WhatsApp, the e2e tests) appears there within 3 s (`evidence/board.json`).

The pages above replay the states the server goes through. They are a labelled walkthrough, not a live chat; see
[LIMITS.md](LIMITS.md) for what is live.

## The criteria, and where to look

| Criterion | Where Nod answers it | Files |
|---|---|---|
| Problem clarity | One problem: a guest request that needs one yes from a person who is not there. README «The problem». | `README.md` |
| Workflow depth and logic | Ten request types, each with required fields, an automatic rule, offers and a fallback; a state machine with deadlines in SQLite; a follow-up ladder; a satisfaction question after close and a «working now?» check after a fix; a No or a low rating reopens the request. | `config/escalation.json`, `src/policy/`, `src/escalation/`, `src/csat/` |
| WhatsApp-native experience | Guests and managers never leave WhatsApp. The guest is answered in their language (English, Hindi, Hinglish, Malay, Tamil); the manager gets one card and decides with one tap. | `kipps/agent.md`, `kipps/templates/`, `config/lang/` |
| Technical feasibility | One container, SQLite, no language model on the server; the Kipps agent applied; Contacts written live; 46 offline scenarios pass. | `evidence/kipps-apply/README.md`, `evidence/contacts/`, `evidence/suite/` |
| Escalation design | Escalate on rules, not on mood: safety words and «I want a person» go to a human at once; everything else only when the rules cannot decide. The card says what was asked, what was tried, the rule and a suggestion. No one waits in silence. | `src/escalation/brief.ts`, `src/escalation/card.ts`, `config/nod.json` `sla` |
| Voice (bonus) | On the follow-up ladder the server calls the duty manager through the Kipps Voice Agent and records the spoken decision (`voice_decision`); the n8n flow has the same call. Tested against a fake Kipps; switched off, as no voice number has been bought. | `src/kipps/voice.ts`, `src/kipps/functions/voice.ts`, `tests/unit/voice.test.ts`, `config/nod.json` `sla.voice_enabled` |

## Call the agent's functions yourself

Run the server locally with `bash demo/run.sh` (Docker). It prints the path secret for that run and a ready command. Two
examples, with `$S` as that secret:

```bash
# A question the hotel has written an answer for
curl -s -X POST http://localhost:3000/api/kipps/$S/answer_lookup \
     -H 'content-type: application/json' -d '{"question_en":"When is breakfast?","topic":"breakfast"}'

# Health: database, property, whether Kipps is configured
curl -s http://localhost:3000/api/health
```

The parameters of every function are in `kipps/functions.json`, which is also what the Kipps dashboard holds.

## Check the numbers

| Claim | Source | Re-run |
|---|---|---|
| 46 of 46 offline scenarios, 16 of 16 escalations, 0 wrong escalations | `evidence/suite/offline-202612171836.json` | `npm run suite:evidence` |
| Contacts written live: six custom fields, one fictional contact created then updated | `evidence/contacts/live-20261217.json` | needs a Kipps key (`npm run kipps:contacts-live`) |
| Kipps host and auth style | `evidence/spikes/S0.json`, `docs/P0.md` | needs a Kipps key |
| n8n node types exist in the published packages | `evidence/n8n/node-types.json` | `npm test` |
