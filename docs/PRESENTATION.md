# Demo-day presentation (3 minutes)

For the Kipps.AI Developer Hackathon Season 2 demo day, if Nod is invited to present. The slides are
[docs/deck.pdf](deck.pdf), generated from [deck/kandungan.json](../deck/kandungan.json); every number on them is read from
`evidence/` or the README when the deck is built, and the build fails on a number it cannot find.

Timings add up to 3:00. Speak to the slide; the words below are a guide, not a script to read.

| Time | Slide | What to say |
|---|---|---|
| 0:00–0:20 | 1. Nod | "Nod is a WhatsApp front desk for small hotels. It acts inside the hotel's own rules, and asks the manager only when one yes is needed. The hotel and its guests are fictional; the Kipps agent and the server are real." |
| 0:20–0:50 | 2. The night without Nod | "11 at night, the air conditioning is broken, the guest wants another room. The person on the phone can't say yes, the manager is asleep, and the guest waits with no answer. With Nod, the rules settle what they can, and the manager gets one clear question for the rest." |
| 0:50–1:30 | 3. Save, action, follow-up | "The Kipps agent talks; my server decides. Save: the booking lookup stores the guest as a Kipps contact. Action: the policy engine either acts, or sends the duty manager one card with a signed link. Follow-up: nobody waits in silence. A reminder at 5 minutes, the backup manager and a guest update at 10, the fallback at 30, then one satisfaction question." |
| 1:30–2:05 | 4. How Nod uses Kipps | "Inside Kipps: the agent Nod Desk, whose rules live as files in the repo; API functions that call the server; Assign to Human Agent and Tag Contact; Contacts with custom fields; send-template for every message the server sends. The same ladder is also exported as an n8n flow." |
| 2:05–2:35 | 5. Escalation, measured offline | "Forty guest conversations in four languages, run against a fake Kipps: all pass, every one that needs a manager reaches one, and none that doesn't is escalated." |
| 2:35–3:00 | 6. Honest limits | "What isn't live yet: the templates still need approval before the card reaches a phone, and no guest chat on WhatsApp has been measured. You can try the whole flow now at nod.sasateguh.com/stage. Thank you." |

## If a live demo is possible

Open [nod.sasateguh.com/stage](https://nod.sasateguh.com/stage) and press **Play** (about a minute); it replays the server's states
and says so on screen. For questions about a specific rule, open `/settings`: every rule, minute and message shown there is a file in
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
