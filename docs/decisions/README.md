# Decision records

One file per decision. Smaller choices are in [`../02-DECISIONS.md`](../02-DECISIONS.md).

- [D-N01](./D-N01-one-agent-and-api-functions.md): One Kipps WhatsApp agent, actions through API functions
- [D-N02](./D-N02-signed-decision-page.md): The signed decision page is always built; WhatsApp buttons are gated
- [D-N03](./D-N03-deterministic-server.md): The decision layer is deterministic, with no language model on the server
- [D-N04](./D-N04-templates-per-language.md): Message templates: submitted on connection day, one name per language
- [D-N05](./D-N05-credit-budget.md): Credit budget in config, with a fixed judge reserve
- [D-N06](./D-N06-udaipur-default.md): The default demo property is in Udaipur
- [D-N07](./D-N07-polling-not-streaming.md): The board polls every 2 seconds instead of streaming
- [D-N08](./D-N08-sqlite-single-property.md): SQLite for one property; Postgres with per-property access rules for many
- [D-N09](./D-N09-in-process-timers.md): SLA timers run in the process, with deadlines stored in the database
- [D-N10](./D-N10-guest-language.md): Guest language: detected by the agent; server texts are fixed per language
- [D-N11](./D-N11-no-phone-numbers.md): No phone numbers in git
- [D-N12](./D-N12-licence.md): Proprietary licence with a judging grant
- [D-N13](./D-N13-judge-mode.md): Judge mode: a sandbox booking, a fast clock, and the decision link in the same chat
- [D-N14](./D-N14-hinglish-template.md): Hinglish guests receive the English template
- [D-N15](./D-N15-contacts-core.md): Kipps Contacts become core, not gated
- [D-N16](./D-N16-n8n-follow-up.md): The follow-up ladder can be sent by an n8n flow
- [D-N17](./D-N17-contacts-save.md): The server saves each guest as a Kipps contact with custom fields
- [D-N18](./D-N18-csat-after-close.md): One satisfaction question after a request closes
- [D-N19](./D-N19-voice-call.md): The Kipps Voice Agent call to the duty manager
