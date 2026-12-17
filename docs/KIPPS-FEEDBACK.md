# Kipps platform feedback

Functional issues and gaps we met while building Nod on the Kipps API and dashboard, each with the file that records it.
Nothing here is a security issue. Readings are from our own organisation, 16 December 2026, unless a line says otherwise.

| # | Where | What we saw | What would help | Record |
|---|---|---|---|---|
| 1 | API host | The documented host `api.kipps.ai` does not resolve. The API answers at `https://backend.kipps.ai`. | The working host in the developer docs. | `evidence/spikes/S0.json`, `docs/P0.md` |
| 2 | API auth | `Authorization: Api-Key <key>` returns 200 "Credentials are valid.". The same key sent as `Bearer` returns 401 with a JWT error ("Given token not valid for any token type"), which reads as a bad key, not a wrong header style. | A 401 message that names the expected `Api-Key` header. | `evidence/spikes/S0.json` |
| 3 | WhatsApp templates | `GET /integrations/get-whatsapp-templates/` returns 404 "WhatsApp integration not found for the organization." before a number is connected. A 404 cannot be told apart from a wrong path. | 200 with an empty list, or 409 with a stable error code. | `evidence/spikes/S0.json` |
| 4 | Credits | No wallet or usage endpoint answers (`/wallet/`, `/billing/wallet/`, `/tenant/wallet/`, `/billing/`, `/usage/` all 404). The credit cost of an AI reply, a template and a function call is not published. | A read-only wallet endpoint and a published price per metered action, so an integration can guard its own spend. | `evidence/spikes/S4.json` |
| 5 | Voice numbers | The monthly price of a voice number shows only on the dashboard purchase button; no phone-number endpoint answers. | The price in the docs or a read-only endpoint, before purchase. | `evidence/spikes/S8.json` |
| 6 | Testing an agent | "Test WhatsApp Agent" stays disabled until a WhatsApp number is connected, so API functions cannot be tried end to end before the Meta connection. | A test chat in the dashboard that calls the agent's functions without a number. | `evidence/kipps-apply/README.md` (step 8) |
| 7 | API function form | Attributes offer string, number, integer, boolean, object and array, with no enum, so allowed values go into the description text. | An enum (allowed values) field on string attributes. | `evidence/kipps-apply/README.md` |
| 8 | Knowledge | File upload accepts PDF only. Markdown has to go through "Paste text", which has no document name field. | Markdown or text upload, or a name field on pasted text. | `evidence/kipps-apply/README.md` |
| 9 | n8n node | In `n8n-nodes-kipps` 1.1.0 the WhatsApp branch builds the template values from an empty object and never reads the mapped Parameters field, so `send-template` goes out with empty `{{1}}`… slots (read from the published package on 17 December, not run). | Read `mappedParameters` into the body values. | `evidence/n8n/node-types.json`, `n8n/README.md` |
