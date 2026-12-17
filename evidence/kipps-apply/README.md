# Kipps apply: 16 December 2026

Applied from `kipps/APPLY.md` in the Kipps dashboard (organisation `Personal-1627`, the owner's account), 18:14–18:50 MYT,
by a browser session. Agent: **Nod Desk**, id `1f3a9881-f73e-40cc-9d32-31302c76015c`.

| Step | State | Screenshot |
|---|---|---|
| 1 Agent | Done. "Create Blank Agent" creates the agent at once as "WhatsApp Agent 1"; renamed to `Nod Desk` in WhatsApp Settings. | `2026-12-16-01-agent.png` |
| 2 Inactivity 1440 | Done, read back after reload. | `2026-12-16-02-settings.png` |
| 3 Instructions | Done: the text below the line in `kipps/agent.md`, read back equal after reload. Saving needs a provider and model: **openai / GPT 4.1** was chosen (other choices: GPT 5 Mini; gemini). | `2026-12-16-03-instructions.png` |
| 4 Knowledge | Done: knowledge base `udaipur`, `kipps/knowledge/udaipur.md` pasted (2,433 characters), trained, attached to the agent. | `2026-12-16-04-knowledge.png`, `2026-12-16-04-knowledge-agent.png` |
| 5 API functions | Done: `lookup_booking`, `answer_lookup`, `request_action`, `check_status`, `judge_mode`; POST, URL with the secret (covered), parameters as in `functions.json`. Each reopened and compared field by field. | `2026-12-16-05-<name>.png` |
| 6 Built-in | Partly: **Assign to Human Agent** done (Specific Person: the owner account). **Send WhatsApp Notification** waits for the template, which needs the number. **Tag Contact** not added: the dashboard asks for a function name, a "when to call" text and a fixed tag list, none of which this repo defines yet (D-N15 names `nod:<type>:<outcome>`, and `agent.md` has no tag rule). | `2026-12-16-06-assign-human.png`, `2026-12-16-06-built-in.png` |
| 7 Templates | Not done: no WhatsApp number is connected (Integration → WhatsApp Business still shows "Integrate"; the agent's number list shows "No data"). | `2026-12-16-07-whatsapp-not-connected.png` |
| 8 Test | Not done: "Test WhatsApp Agent" is disabled without a number, and the live server answers 404 on `/api/health` and `/api/kipps/…` (it runs `v0.1.1`, deployed before these routes). | — |
| 9 Readings | Wallet: Available 1000.00, Subscription 0.00, Top Up 1000.00, no transactions. Tag Contact is offered in the agent's Add Function list. Plan card ("View Plan") and the phone number purchase page ("Buy Phone Number") were not opened: both lead to payment. | `2026-12-16-09-wallet.png`, `2026-12-16-09-tag-contact.png` |

Labels that differ from `APPLY.md`:

- "WhatsApp Agents → create a WhatsApp AI Agent" is "Create Your First WhatsApp Agent → Create Blank Agent".
- "End Conversation After Inactivity" and the agent name are both on the **WhatsApp Settings** tab; instructions are on the **AI** tab ("Default Instructions").
- Knowledge "upload the file" accepts PDF only; markdown goes in "Paste text", which has no document name field.
- API Function parameters are called **Attributes**; types offered: string, number, integer, boolean, object, array; there is no enum field, so enum values are listed in the description.
- There is no "session phone number" setting on the API Function form.

## 17 December 2026

| Step | State | Record |
|---|---|---|
| 3 Instructions | Applied again from `kipps/agent.md` after the CSAT rule was added. | `2026-12-17-03-instructions.png` |
| 5 API functions | `record_csat` (added to `kipps/functions.json` with the satisfaction question) is not on the agent yet. | `evidence/templates.json` `functions_missing` |
| 6 Built-in | **Tag Contact** added as `tag_room_move_approved` (one Tag Contact function per tag; the dashboard asks for a fixed tag list). **Send WhatsApp Notification** not added: it needs the approved `nod_manager_card_en`. | `2026-12-17-06-tag-contact.png`, `evidence/templates.json` `built_in` |
| 7 Templates | The number is connected and active on Nod Desk (`evidence/whatsapp.json`); none of the nine templates (seven plus the two Tamil ones, D27) is submitted yet. | `evidence/templates.json` (`npm run kipps:status`) |
