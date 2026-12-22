# Putting Nod Desk into Kipps

Everything the Kipps dashboard holds for Nod is kept in this folder; the dashboard is a copy of it. Change the files first, then
apply them again with these steps. Screen labels below are the ones the Kipps documentation uses; if the dashboard shows another
label for the same thing, follow the dashboard and note the label in the evidence file.

Before you start:

- The WhatsApp number is connected to the Kipps account (Integrations → WhatsApp → Login with Facebook).
- The demo server answers: `https://nod.sasateguh.com/api/health` returns `ok`.
- You have the function path secret `NOD_FN_SECRET` from the server's runtime secrets. Never paste it into a file, a screenshot,
  a chat or a ticket. Screenshots of a function's URL must cover the secret.
- `npm run kipps:kb` has been run and `git status` shows no change under `kipps/` (the files match `config/`).

Save each screenshot as `evidence/kipps-apply/<YYYY-MM-DD>-<step>.png` (for example `2026-12-17-03-instructions.png`). The
screenshots stay out of git (`.gitignore`): dashboard pages can show the WhatsApp number or account details. The tracked record
is the text file `evidence/kipps-apply/README.md` (see «After applying»).

## Steps

1. Open app.kipps.ai and sign in. Open **WhatsApp Agents** and create a **WhatsApp AI Agent** named `Nod Desk` (or open it if it
   exists). Screenshot: `01-agent`.
2. In the agent's settings, set **End Conversation After Inactivity** to `1440`. On the AI tab: Temperature `0.7`, Web Search off,
   **Enable image understanding** on. Save. Screenshot: `02-settings`. `0.7` was kept after a short comparison with `0.2` that was too
   small to rank them (`evidence/live/20261222-same-chat.json`). A shorter inactivity limit did not start a new conversation in an old chat.
3. Open the agent's instructions. Paste everything below the line in `kipps/agent.md`, unchanged, with the «Hotel facts» block and
   its two marker lines. Save. Screenshot: `03-instructions`. A changed fact in `config/` needs `npm run kipps:kb`, then steps 3 and 4 again.
   The «Photos» rule only matters while **Enable image understanding** is on.
4. Open the agent's knowledge base. Add `kipps/knowledge/udaipur.md` (upload the file, or paste its text as one document named
   `udaipur`). Remove any older copy. Screenshot: `04-knowledge`.
5. Open **Function Call** and add one **API Function** for each entry of `kipps/functions.json` whose `gate` is `null`
   (`lookup_booking`, `answer_lookup`, `request_action`, `check_status`, `judge_mode`, `record_csat`, `record_fix_check`,
   `manager_inbox`, `manager_cards`, `guest_context`, `decide_request`):
   1. Name and description: copied from the file.
   2. Method `POST`; URL = the file's `url` with `{NOD_FN_SECRET}` replaced by the secret, followed by the function name.
   3. Parameters: one per entry of `parameters`, with its name, type, description and required flag. For `type`, list the
      `enum` values in the description if the dashboard has no list field.
   4. Leave the session phone number setting at its default (the active WhatsApp session's number).
   5. When a function was added later, open `request_action` (Kipps delivers it), copy its whole URL and paste it into the
      new function with only the last part changed to the new name; save and reopen to compare. Do this again for any
      function that `npm run live:reach` lists as never reached (D76).
   6. `manager_cards` is added as a new function (Add Function, not an edit of `manager_inbox`), URL from `request_action`'s
      as in 5, its one parameter `phone` with **Required** set to No. Leave `manager_inbox` in place (D77).
   7. `decide_request` is added the same way as 6 (Add Function, URL from `request_action`'s with the last part changed), with
      four parameters: `choice` (Required, values approve / change / decline in the description), `code` (Required), `note`
      and `phone` (both Required No). Paste the instructions again afterwards: rule 13 names it (D100).
   Screenshot each function with the URL covered: `05-<function name>`.
6. Turn on the built-in functions **Assign to Human Agent** (assignee: the owner's Kipps account; description: «Call
   `Assign to Human Agent` only when the function returned `handover: true`, or when the call failed.», D133), **Send WhatsApp
   Notification** (template `nod_manager_card_short_en`, number list: the duty managers only) and **Tag Contact**. Screenshot:
   `06-built-in`.
7. Templates: submit exactly these seven, each as a WhatsApp template with the file's `name`, `category` (Utility), `body`,
   the `example` values as the samples for `{{1}}`, `{{2}}`, … in order, and the `buttons` when the file has them. Language:
   `en` = **English (US)**, `hi` = **Hindi** (the only two the Create Template form offers).
   - Manager card, two variants sent at once: `nod_manager_card_short_en` (three slots, the decision link in the text, no
     button) and `nod_manager_card_btn_en` (the same text with quick replies Approve / Change / Take over).
   - Guest update notice: `nod_request_notice_en`, `nod_request_notice_hi` (the request id only; the guest's reply gets the
     update through `check_status`). They replace `nod_request_status_*` and `nod_guest_update_*`, which Meta filed as
     Marketing (readings of 17 Dec 18:33 UTC and 18 Dec 02:01 UTC): leave those four where they are, do not resubmit or edit
     them; the server no longer sends them.
   - Satisfaction question: `nod_csat_en`, `nod_csat_hi`.
   - Fix check after an approved fix: `nod_fix_check_en`, `nod_fix_check_hi` (quick replies from the file).
   - Kept, not submittable: `nod_manager_card_en` (eight slots; Meta refused it with «Params Words Ratio Exceeds Limit», 18 Dec)
     and, for languages the form does not offer (those guests get the English template, the agent still replies in their
     language), `nod_request_notice_ms`, `nod_request_notice_ta`, `nod_csat_ta`. Their files say `"submittable": false`.

   Submit each for approval as soon as the number is connected. Screenshot the template list with its review status:
   `07-templates`. The server sends the card `config/nod.json` `card.template` names (now the short card). A template name is
   kept by Meta for good, so a changed card gets a new name, never an edit. When `npm run kipps:status` lists a template under
   `templates_recategorised` (Meta filed it as Marketing), write a Utility version under a new name the same day.
8. Test in the agent's test chat: send `judge mode`. Expected: a booking code starting `NOD-J` and three messages to try. Send
   the first of them. Expected: the agent says the duty manager has been asked, with a wait in minutes, and the chat shows a
   decision link. Screenshot: `08-test`. Open the link, press Approve, then ask the agent «any news on my request?».
   Expected: it calls `check_status`, gives the answer, and tags the contact `nod:room_move:approved` with Tag Contact. Open
   the contact in Kipps Contacts and screenshot its tags: `08-contact-tag`. Put the address of that Contacts page into
   `config/nod.json` `kipps.contacts.dashboard_url` (the board links to it).

9. Readings for the P0 measurements (read only; buy nothing). Screenshot each: the wallet balance (`09-wallet`), the plan card
   with its feature list, including Campaign Feature (`09-plan`), the agent's built-in function list showing whether Tag Contact
   is allowed (`09-tag-contact`), and the phone number purchase page showing "Buy For [X] credits / month" without pressing it
   (`09-voice-price`). Write the balance and the price into `evidence/credits.json` and `evidence/spikes/S8.json`. The server writes contacts
   and their custom fields through the Contacts API (D-N17); `config/nod.json` `kipps.contacts.enabled` switches it on
   (`docs/LIMITS.md`).

10. The manager's alert (D138): open the workflow builder and create a campaign named `nod-manager-alert` with the two steps in
   `kipps/flows/nod-manager-alert.json`.
   1. In Contacts, add the custom field `nod_request` (Text); `room` and `last_request` exist already.
   2. **API / Webhook** trigger: map `phone`, `first_name` and the three `custom_fields` as the file's `fieldMapping` shows.
   3. **WhatsApp Notification**: «Kipps.AI number», template `account_event_alert_v1`, the two values under `parameters`, and one
      number: the duty manager's. The file holds `{manager}` in its place; never write the number into a file.
   4. Start the campaign, then put its id into `config/nod.json` `kipps.alert.campaign_id`. The server uses its own API key; the
      webhook secret is not needed. `kipps.alert.hours` must match the hours Kipps shows for the campaign.

11. The quiet guest (D140): turn on **AI Follow-up** with the two numbers in `kipps/follow-up.md` and paste the text below its line.
   Test both ways in judge mode, writing nothing after the request: approve it, and the follow-up must carry the decision; leave
   it open, and the follow-up must say it is still with the manager. If one claims a decision nobody made, turn AI Follow-up off.

12. «Take the call» (D142), on the voice agent "Nod Duty Call": save the welcome message and the instructions of `kipps/voice-agent.md`,
   turn on «Start call automatically» in Embed > Web Integration, and update the description of `voice_decision` and of its
   `escalation_id` from `kipps/functions.json`; the older text there tells the agent to leave the id out of a browser call.

## After applying

- Record in `evidence/kipps-apply/README.md` the date, which steps were done, and any label that differed from this file.
- Read back what the dashboard holds: `npm run kipps:status -- --write` (two free GETs, key in the environment) compares the
  live template list and the agent's functions with this folder and writes `evidence/templates.json`: each
  template's review state, the functions still missing, the built-ins found, and `ready_for_live_test` (step 8 can start).
- If the Kipps API shows it can write an agent's instructions and functions (spike S0), `npm run kipps:apply` prints the same
  plan from these files and is the place to automate these steps; until then it prints the plan only.
