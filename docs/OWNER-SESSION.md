# Phone session for the video (20 minutes or less)

One short session on two real phones to record Nod on WhatsApp for the submission video. If the session does not happen, the
video is cut from [/stage](https://nod.sasateguh.com/stage) and the board instead, and says it is a replay.

**Roles.** A personal phone plays the **guest**. A second phone plays the **duty manager**. Neither number is written into this
repository, the video or any log: the server keeps a guest's number in memory for the open request only (D-N11), and manager
numbers live in the server's private state.

## Before the session (not on the phones)

1. `evidence/whatsapp.json` shows the number connected to the agent (true since 17 December).
2. The duty manager's number is in the server's private state, and `/api/health` reports `managers` of 1 or more.
3. For the manager to receive the card on WhatsApp, `npm run kipps:status` must show the templates approved
   (`evidence/templates.json`). Until then, use judge mode (step 3 below): it shows the decision link in the guest chat
   instead, so one phone can play both roles.
4. Screen recording is switched on for both phones; notifications that could show other chats are silenced.

## On the phones (about 10 minutes)

1. **Guest phone:** message the Nod Desk number: `Hi, my booking code is …` (any code from the fictional stay plan, or use step 3).
2. **Guest phone:** `AC kharab hai, room badal do`. Nod moves the guest to a free room of the same type and says so in Hinglish.
   Then `Kal 3 baje tak ruk sakte hain?`: past 12:00, so Nod says the duty manager has been asked.
3. **Judge mode (when the templates are not approved yet):** send `judge mode`. Nod creates a sandbox booking with a fast
   clock (one minute takes 6 seconds) and sends the decision link into the chat. Repeat step 2.
4. **Manager phone (or the link from step 3):** open the card's link, tap **Approve**. The guest phone gets the answer in
   Hinglish.
5. **Do nothing for about a minute in judge mode** to record the follow-up ladder: reminder, backup and guest update.
6. **Guest phone:** after the request closes, answer the satisfaction question with a number from 1 to 5.
7. Optional: one message in Hindi (Devanagari) and one in Malay, to show the reply in each language.

## After the session

- Stop both recordings. Blur or crop every phone number and profile picture before any frame is used.
- Run `npm run kipps:status -- --write` and check the board at `/board`: the request, the decision and the score appear there.
- The video uses only what the recording shows; numbers in narration come from `evidence/` files.
