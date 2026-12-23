# Demo-day presentation (3 minutes)

For the Kipps.AI Developer Hackathon Season 2 demo day, if Nod is invited to present. The slides are
[docs/deck.pdf](deck.pdf), generated from [deck/kandungan.json](../deck/kandungan.json); every number on them is read from
`evidence/` or the README when the deck is built, and the build fails on a number it cannot find.

Timings add up to 3:00. Speak to the slide; the words below are a guide, not a script to read.

| Time | Slide | What to say |
|---|---|---|
| 0:00–0:20 | 1. Nod | "Nod is a WhatsApp front desk for small hotels. It acts inside the hotel's own rules, and asks the manager only when one yes is needed. The hotel and its guests are fictional; the Kipps agent and the server are real." |
| 0:20–0:50 | 2. The night without Nod | "11 at night, the air conditioning is broken, the guest wants another room. The person on the phone can't say yes, the manager is off shift, and the guest waits in silence. With Nod, the rules settle what they already allow, and the duty manager gets one clear question for the rest." |
| 0:50–1:30 | 3. Save, action, follow-up | "The Kipps agent talks; my server decides, with no language model on it. Save: the booking lookup stores the guest as a Kipps contact with seven custom fields. Action: the policy engine either acts, or sends the duty manager one card with a signed decision link. Follow-up: a reminder at 5 minutes, the backup manager and a guest update at 10, the fallback at 30, then a 1 to 5 satisfaction question." |
| 1:30–2:05 | 4. How Nod uses Kipps | "Inside Kipps: the agent Nod Desk, whose rules live as files in the repo; ten API functions on the live agent, five of which have already reached the server from a chat; Assign to Human Agent and Tag Contact; Contacts with custom fields, written live; send-template for the messages the server sends. The same ladder is also exported as an n8n flow, offline: checked by tests, not run inside n8n." |
| 2:05–2:35 | 5. Escalation, live on WhatsApp | "On 21 December one late checkout ran end to end on WhatsApp. The duty manager approved it from the link after 139 seconds, and when the guest wrote again they got the answer in the same chat. Their Kipps contact ended closed. On 23 December the Kipps voice agent read a guest's request out in the browser, a recorded voice said approve, and the guest was told in the chat; no phone rang. Offline, 47 of 47 scenarios pass." |
| 2:35–3:00 | 6. Honest limits | "What isn't live yet: Meta refuses every template with error 131042, so no card or reminder arrives by itself, and the guest hears a decision by writing again. In one old chat the agent wrote a false approval five times; the server changed nothing. On 23 December 19 of 20 messages got the right call and all five planned escalations were decided within five minutes; the day before, on another model, two answers were wrong. You can try the whole flow now at nod.sasateguh.com. Thank you." |

Before speaking, check the slide numbers against the current [docs/deck.pdf](deck.pdf): if a later live run or template
review changed the evidence, the deck is rebuilt and these lines follow it, never the other way round.

A 38-second opening clip (the real WhatsApp chat, the request sent to the duty manager, and the name card) can be cut from the
start of the demo video if the session allows a clip instead of slide 2.

## If a live demo is possible

Open [nod.sasateguh.com/try](https://nod.sasateguh.com/try), pick a guest message, send it, then play the manager: approve or
decline. As a fallback, [/stage](https://nod.sasateguh.com/stage) replays the server's states (about a minute) and says so on screen. For questions about a specific rule, open `/settings`: every rule, minute and message shown there is a file in
`config/`.

## Likely questions

- **Is there a language model on your server?** No. The Kipps agent understands the guest; the server only applies written rules, so
  the same request always gets the same decision.
- **What if the manager never answers?** At 30 minutes the ladder applies the fallback the rule names and tells the guest.
- **What is live?** The current state of each Kipps part is in the README table "How Nod uses Kipps" and in
  [docs/LIMITS.md](LIMITS.md). Do not claim anything that table does not show as live.

## Rebuilding the slides

Edit `deck/kandungan.json`, then run the house deck engine against the repository; it writes `deck/index.html`, `docs/deck.pdf`
and `deck/JANA.json` (sha256 of the inputs and the PDF). Fonts and colours come from `app/tokens.css` and `deck/fon.css`.
