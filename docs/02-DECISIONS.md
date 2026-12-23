# Decisions

Short log of choices that shape the code. Larger ones get their own file in `docs/decisions/`.

## D1. Stack and starting point (16 December 2026)

**Decision.** One TypeScript / Next.js app holds the public pages, the board and the API functions the Kipps agent will call.
The page scaffold is our own starter code (tokens, device frames, stepper, language switch, deploy script). Its sample product was
removed completely; the conversations, the state machine and the screens are Nod's.

**Why.** One container is easy to run, judge and roll back. A tested scaffold leaves build week for the part that is new: the
rules, the decision card and what happens when nobody answers.

**Consequences.** Node 22 or newer. Data is SQLite on a named volume. Two languages (English, Malay) from the first commit.

## D2. The walkthrough is scripted, and says so (16 December 2026)

**Decision.** `/`, `/try` and `/stage` play three written conversations from `data/demo.json` through `lib/machine.ts`. The table
"What is real in this build" marks them as scripted and lists what is not built yet.

**Why.** The flow can be judged and tested before the agent is connected, without pretending that it is.

**Consequences.** When a part becomes real, its row in `data/demo.json` and its words in `messages/*.json` change in the same commit.

## D3. The gate (16 December 2026)

**Decision.** `scripts/gate.sh` runs the unit tests, the type check and the production build. CI runs the same file. Browser tests
(`npm run e2e`) run separately on WebKit iPhone 13 and Chromium 1440.

## D4. How the demo is hosted (16 December 2026)

**Decision.** One container, `nod-web`, started by `deploy/deploy.sh` from `deploy/compose.yaml` and reached by name through the host's
Traefik proxy at `nod.sasateguh.com` (one router, one host name). No port is published on the host.

- The compose service is called `nod-web`, not `web`: on a shared Docker network a service name becomes a network-wide alias, and a
  generic name can capture another project's traffic.
- Secrets reach the container only at run time through `env_file`: `state/nod.env` (function-path and link secrets, required) and
  `state/kipps.env` (the Kipps API key, optional until it exists). Both live in the git-ignored `state/` folder, mode 0600.
- State that must survive a redeploy (the SQLite file of the mock property system, the event log, learned answers) goes in the named
  volume `nod-data`, mounted at `/data` (`NOD_DATA_DIR`). The volume has a fixed name so a `down -v` from another folder cannot target
  it, and the host's nightly backup copies it.
- Limits: 0.5 CPU and 512 MB, so a runaway request loop cannot starve other sites on the same host.

**Undo.** `bash deploy/deploy.sh --rollback` returns to the previous image; `docker compose -p nod down` stops the site and keeps
the volume.

## D5. Values live in `config/`, checked before they run (16 December 2026)

**Decision.** Every value that a hotel would change (policy thresholds, prices, SLA minutes, link lifetime, rate limits, credit
budget, guest texts) lives in a JSON file in `config/`. `src/config/load.ts` is the only reader: it parses each file with a schema
(`src/config/schema.ts`, zod) and then checks rules that span files (`src/config/checks.ts`), such as "every offer has a text in every
language" and "the budget never spends the judge reserve". A broken file stops the build and the tests with the file name and the field.
`/settings` shows every value with the file it comes from, read only.

**Why.** A manager's rule should change by editing one file, and a typo should fail in CI, not in a guest's chat.

**Consequences.** Unit tests run on vitest (`tests/unit/`), next to the static floor on `node --test`; `npm test` runs both. The
tests break copies of the real config to prove each rule bites, and never pin a value the owner may change. The larger decisions
of the product are in `docs/decisions/` (D-N01 to D-N17).

**Undo.** Revert the files; nothing outside `config/`, `src/config/` and `/settings` reads them yet.

## D6. How the policy engine decides (16 December 2026)

**Decision.** `src/policy/engine.ts` `decide(request, facts, load, config)` is a pure function. Gates run in this order: rate limits
(`busy`, HTTP 429: 20 requests per booking per hour, 600 function calls per hour, from `config/nod.json`), completeness (`needs_info` with
the `missing` fields from `config/escalation.json`), duplicates (an open request with the same `dedupeKey`), then one rule per type in
`src/policy/rules.ts`. A rule answers `auto`, `manager` or `refuse`, with a reason id and the clause and threshold path it used.

- Edges follow the clause wording: "up to", "until" and "from" include the edge (₹300, 12:00, 16:00, 06:00 and 23:00, 3 nights);
  "under 80 % full" excludes it.
- A fact the rule needs but the property system did not give (occupancy, free rooms, waivers used, room state) sends the request to the
  manager. Unknown never becomes yes.
- A late checkout after `manager_until` is `refuse` with the full night rate of the guest's room: the desk does not grant it, the guest can
  book another night.
- A time that is not `HH:MM` or an amount that is not a number counts as a missing field, so the agent asks again instead of guessing.
- Safety reports and requests for a person skip the rate limits: they always reach someone.
- Rate counts live in memory (`src/policy/rate.ts`); one process serves the demo (D-N08). A restart forgets them, which is only less strict.

**Tests.** `tests/unit/policy.test.ts` holds one table per type on a frozen fixture of the thresholds, a row on each side of every edge.
`tests/unit/policy-gates.test.ts` covers the gates, priorities, hints and the same edges read from the live `config/`, so an owner's edit
moves the decision and the tests stay green. Changing any comparison by one (for example `>` to `>=` on ₹300) turns them red.

**Undo.** The engine is not wired to a route yet; removing `src/policy/` and its two test files undoes it.

## D7. The mock property system, payments and event log (16 December 2026)

**Decision.** One SQLite file (`nod.db` in `NOD_DATA_DIR`, the `nod-data` volume) holds the mock property system, the mock payments
and the event log, opened through Node's built-in `node:sqlite` (no native package to compile in the image).

- `src/db/migrations.ts` lists numbered schema steps; `migrate` runs each once inside a transaction and records it in
  `schema_migrations`, so every boot can call it. Steps only create tables or add columns: a table is never dropped or rebuilt
  (in SQLite a rebuild silently loses child rows). `tests/unit/db.test.ts` fails on a step that drops or renames a table.
- `PmsPort` (`src/pms/port.ts`) is what the desk may ask and change: bookings, rooms, occupancy, free clean rooms, waivers, and
  `facts(code, open)`, which returns exactly the `Facts` the policy engine reads. `SqlitePms` implements it. "Tonight" and "tomorrow"
  are dates in the property's time zone at an injected clock. A booking that is unknown, cancelled or checked out gives no booking
  facts, so the engine sends the request to a person.
- A room move is refused into a room that is taken on any remaining night of the stay, dirty, or has an open fault. The old room
  is marked dirty. A late checkout stores the new time; a waiver is a row, and counts against "once per stay".
- The demo guests and stays are fictional and live in `data/pms.seed.json`, as days from today, so a fresh volume or `reset()`
  always shows guests in house. Rooms come from `config/property.<id>.json`. The seed is checked against the property: known rooms
  and languages, one stay per room per night, unique codes.
- `PaymentPort` with `MockPayments`: a charge returns a demo pay link and waits (`link_sent`) until confirmed; a refund is recorded at
  once. No money moves and nothing leaves the server (real payments are out of scope).
- Every change writes one event (`area.what_happened`) in the same transaction. Strings that look like phone numbers (10 or more
  digits) are masked to the last two digits before they are stored, in the booking code and reference as well as the data. Ids the
  desk generates (`src/ids.ts`) are letters only, so a random id can never be mistaken for a phone number. `src/events/export.ts` builds `evidence/events-<name>.json`
  (fictional, counted per kind) and refuses to write a file that fails its schema or holds a phone number.

**Not yet visible.** Nothing on the site calls these modules yet, so the "Booking system" row of "What is real in this build" stays
"Not built yet" until the agent functions use it (P7), as D2 requires.

**Undo.** Revert the commit; the volume file can be deleted or kept, nothing else reads it.

## D8. Escalation states, the SLA ladder, the manager card and decision links (16 December 2026)

- `src/escalation/machine.ts` is the closed state table of PRD §5.5; `src/escalation/store.ts` writes each move in one transaction
  with its `escalation.<state>` event and refuses any move the table does not allow. A fifth small module (`store.ts`) keeps SQL out of
  the pure machine.
- **Completeness (H3).** A card with an empty slot is never sent: the request stops at `incomplete` with the missing slot names and
  goes back to `draft` when the agent fills them.
- **SLA ladder (D-N09, H4).** Steps come from `config/nod.json sla.ladder` (`ladder_p0` for P0). The next due time is a column, the
  timer is a 1 s in-process tick (`sla.tick_ms`) started from `instrumentation.ts`. After a restart the first tick fires every step
  that came due while the server was down, once each and in order, so a guest update or a backup page is late but never lost. A
  later step never moves the state backwards. The voice step (G-v) only changes the state when `sla.voice_enabled` is true; until
  then it is logged as `escalation.ladder` with `skipped: true`. The last step expires the request with the type's `on_expire`
  outcome; outcomes starting `stay_open` can still be decided by a manager.
- **Card (H2).** `config/nod.json card.body` holds the template text with slots `{{1}}`..`{{8}}`; a config check refuses a body that
  drops a slot or names a link life other than `links.ttl_min`. Line breaks and tabs become spaces. A body over `card.max_words`
  is shortened in the free-text slots (ask, tried, policy, suggestion), at most halving one slot per pass; the room and link never are.
- **Links (D-N02).** `base64url(claims).base64url(HMAC-SHA256)`, claims = escalation, manager, expiry, one-time nonce. Opening the
  page only verifies (the page can still be shown read-only); acting consumes the nonce in `link_uses`, so a link acts once. The
  token is never logged. `NOD_LINK_SECRET` shorter than 32 characters stops the server instead of signing weak links.
- The SLA effects (messages to managers and guests) are an injected function; P7 wires it to the Kipps client. Until then a fired
  step is an event only.

**Undo.** Revert the commit. Migration 3 only adds two tables; an old build ignores them.

## D9. The agent's API functions and the Kipps client (16 December 2026)

**Decision.** `POST /api/kipps/<secret>/<function>` serves the five functions of the Kipps agent. Code lives in `src/kipps/`
(one file per function under `src/kipps/functions/`); `/api/health` reports the desk without secrets.

| Function | Parameters | Answer (besides `ok` and `reply`, the sentence for the guest from `config/lang`) |
|---|---|---|
| `lookup_booking` | `booking_code`, `last_name`, `lang` | `found`, `booking` (code, name, room, dates). Both must match. |
| `answer_lookup` | `question_en`, `topic`, `lang` | `found`, `answer_en`; no match → `next: request_action`, `type: unknown_question` |
| `request_action` | `type`, `booking_code`, `lang`, `guest_text`, `ask_en`, `tried`, `phone`, the type's fields | `result` (`done`, `needs_info` + `missing`, `refused` + `clause`, `duplicate`, `busy` with HTTP 429, `sent_to_manager` / `handover` / `safety` + `escalation_id`), `handover` |
| `check_status` | `escalation_id` or `booking_code`, `lang` | `state`, `outcome`, `choice`, `waiting`, `handover` |
| `judge_mode` | `lang` | `booking_code`, `last_name`, `room`, `try_messages` |

- **Access.** The path secret (`NOD_FN_SECRET`, at least 32 characters) is compared as SHA-256 digests with `timingSafeEqual`; a
  wrong secret answers 404 like a missing page. An `X-Nod-Key` header is checked when sent and required when `NOD_FN_KEY` is set.
  Parameters may arrive flat or inside `parameters` / `arguments` until S1 shows which one Kipps sends.
- **Answer first, card after.** The card goes to the primary manager in Next.js `after()`, so a slow Kipps call never delays the
  agent's reply. Sends are tried `kipps.send_template_attempts` times (timeouts, network errors and 5xx only). When the first card
  cannot be delivered, or there is no manager to send it to, the escalation logs `kipps.handover` and `check_status` answers
  `handover: true`: the agent hands the chat to a person (Assign to Human Agent). Safety reports and "a person, please" always
  answer `handover: true`. A failed reminder does not, because the manager already has the card.
- **Card completeness (H3) from the chat.** A card slot left empty (no `ask_en`) answers `needs_info`; the agent's next call with the
  same request fills the same escalation and sends it. A safety or person request without a booking uses `card.unknown_guest` for
  the guest slot and the issue for the ask, so it never waits for a name.
- **Doing it alone.** An allowed request changes the mock property system at once (checkout time, room move, waiver; pickup and
  early check-in are recorded as events). A change the property system refuses at that moment (the room was just taken) goes to
  the manager with reason `pms_<code>`: unknown never becomes yes.
- **Judge mode (D-N13).** A booking `NOD-J####` in the judge room with the seeded fault. Its requests run on the fast clock, return
  `decision_link` in the chat and send no card or reminder to a real manager; guest updates still reach the judge.
- **SLA effects (D8).** Reminder → the card again to the primary with a fresh link; backup step → the card to each backup; guest
  update and expiry → `nod_guest_update_<lang>` with the `config/lang` text (Hinglish and languages without a template get the
  fallback, D-N14); the voice step waits for G-v. The effect is wired before the first tick, so steps that came due during a
  restart are sent too.
- **Numbers (D-N11).** Manager numbers come from `NOD_MANAGERS` (JSON in `state/nod.env`) or `state/managers.json`. A guest's number
  passed as `phone` stays in memory for the open request only, never in the database or the log; after a restart the guest hears
  through the agent's `check_status` instead of a template.
- **Kipps client.** Base URL, key and organisation come from `state/kipps.env`; paths, auth header styles, timeout and template
  names from `config/nod.json kipps`. Auth styles are tried in order and a 401/403 moves to the next one (S0); `KIPPS_AUTH_STYLE`
  pins the measured one. The path values follow the shape read in the Kipps n8n node and are confirmed by S0 / S3: changing one is
  an edit to that file.
- **Credit guard (D-N05, PRD §5.8).** Every call names a use. Uses in `budget.json guard.stops` are refused once the last known
  balance is at or below `judge_reserve + margin_above_reserve`; `guard.keeps` (judge WhatsApp) always passes. A 402
  "Insufficient credits" records a zero balance. Each reading is logged as `kipps.wallet`. Live sends count as
  `NOD_CREDIT_USE` (default `judge_whatsapp`); a development server sets it to `development`.
- **Speed.** `tests/unit/kipps-route.test.ts` calls each function 60 times through the real route handler and fails above
  `functions.p95_ms`; it prints one `kipps functions p95` line in the CI log.

**Not decided here.** The agent's instructions and function schemas (`kipps/`, P8) must use these parameter names.

**Undo.** Revert the commit: no table was added (the store gained three patchable text columns it already had), and
`instrumentation.ts` goes back to starting the timer without effects.

## D10. The agent as code: `kipps/` (16 December 2026)

**Decision.** Everything the Kipps dashboard holds for Nod Desk lives in `kipps/`: `agent.md` (the ten rules of PRD §5.2, word
for word), `functions.json` (seven API functions; `manager_reply` and `voice_decision` carry gates G-p and G-v and are not served
yet), `knowledge/udaipur.md` and `templates/*.json`, the last two built by `npm run kipps:kb` from `config/`. `APPLY.md` is the
numbered click path; `npm run kipps:apply` prints the same plan and calls nothing until spike S0 shows the API can write agents.

- **One source.** Template bodies stay in `config/nod.json card` (manager card, its buttons and Meta samples) and
  `config/lang/<lang>.json template` (guest update, CSAT); the property file feeds the knowledge base. `tests/kipps.test.mjs`
  fails when a generated file differs from a fresh build, so a config edit without `kipps:kb` cannot ship.
- **Names aligned with PRD §5.2 (checking D9).** The agent's rules read `status`, `message_hint` and `eta_min`, so every answer
  now also carries them: `message_hint` = `reply`; request_action `status` from `result` (`done` → `auto_done`; `handover` and
  `safety` → `sent_to_manager`, with `handover: true`); check_status `decision` = `outcome`. Requests accept the type's fields
  flat or in `details{}` (flat wins), `guest_lang` as well as `lang`, and `sentiment` (logged only). lookup_booking adds
  `first_name`; answer_lookup adds `source` (`faq`) and `clause`; judge_mode takes an optional `name` for the sandbox booking.
  D9's names stay, so nothing already tested changes meaning.
- **Judge links.** PRD §5.2 lists `decision_link` under judge_mode, but no request exists yet when it runs. The link comes back
  from `request_action` on the judge booking instead (D9), which is the moment it can point at something.
- **CSAT text in every language file.** The language files must share their keys (config check), so Malay has a CSAT line too;
  templates are built only for `csat.template_langs` (`en`, `hi`, PRD §3.2 G-c).

**Undo.** Revert the commit; the server answers with D9's names only and `kipps/` disappears.

## D11. Kipps API host, auth and paths as measured (16 December 2026)

**Decision.** The Kipps client talks to `https://backend.kipps.ai` (`config/nod.json` `kipps.base_url`; `KIPPS_BASE_URL` overrides
it) with `Authorization: Api-Key <key>` first, and uses the official n8n node's paths: `/test/` for the credential test and
`/integrations/whatsapp-agent/send-template/` for templates. The Bearer + organisation style stays second in the ladder.

**Why.** Spike S0 (`evidence/spikes/S0.json`, `docs/P0.md`): the documented host `api.kipps.ai` does not resolve; the
credential test answers 200 on `backend.kipps.ai/test/` with the Api-Key header and 401 with Bearer. The previous config used a
bare `Api-Key` header and guessed paths, which would have failed on the first real send.

**Alternatives.** Keep the host in the runtime env only: rejected, because a value measured once and shared by every
environment belongs in config (owner value 3), and the env still overrides it.

**Open.** No wallet, usage, Contacts or phone-number endpoint answers with this key (404), so S4, S5 and S8 need dashboard
readings (`kipps/APPLY.md` step 9). The official node also sends `template_components` with each template; whether Kipps needs
it is measured in S3 once a number is connected (P14).

**Undo.** Revert the commit; the client goes back to `KIPPS_BASE_URL` and the earlier header.

## D12. Teach once and the offline scenario suite (16 December 2026)

**Decision.** A manager's answer to a new question (`unknown_question`) is saved in the `learned_answers` table
(`src/learn/store.ts`, migration 4) and matched for later guests by word overlap: Jaccard on the normalised `question_en`,
at or above `config/nod.json` `learn.jaccard_min` (0.5). `src/learn/teach.ts` `answerQuestion` decides and closes the
escalation, saves the answer unless the manager unticks "Save for future guests", and sends the first guest the answer in
English after the `update.learned_intro` line of their language file (D-N10). The owner revokes an answer with
`DELETE /api/learn/<id>` and lists them with `GET /api/learn`, both behind `Authorization: Bearer <NOD_ADMIN_TOKEN>` (the
/board button, P13). The 40 offline scenarios live in `tests/scenarios/*.json` (14 escalate, 18 resolve, 4 needs info, 4 teach
once; English, Hindi, Hinglish and Malay in every group); `npm run suite` runs them and `scripts/gate.sh` requires all to pass;
`npm run suite:evidence` also writes `evidence/suite/offline-<YYYYMMDDHHMM>.json`.

**Why.** PRD §5.6 and §5.9, H1. Deterministic matching keeps D-N3 (no model on the server) and makes the suite a real gate.

**Choices made here.**
- **Learned answers match on words only, never on topic.** The agent's topic for a new question is broad ("amenities"); a
  topic match would let one taught answer reply to every question under it. FAQ topics still match first.
- **Revoke keeps the row** (`revoked_at`, `revoked_by`) so the board and the event log can show what was taught. Teaching the
  same question again (same normalised words) revokes the older answer as `replaced:<by>`.
- **A scenario is what the agent would pass**, not raw guest text: offline there is no language model, so each scenario holds
  the guest's words (sent as `guest_text`) and the parameters the agent fills. It runs on a fresh desk over the frozen stay plan
  and policy of `tests/unit` with a fake Kipps, so it pins the rules of the spec, not the owner's later config edits.
- **Classes.** Escalated = `sent_to_manager`, or `safety` / `handover` (the chat goes to a person now). Resolved = done in the
  property system, answered from the FAQ, or refused with the policy clause, with no escalation open and no message sent.
  Escalation recall in the evidence file counts the 14 must-escalate scenarios.
- **Two pseudo-steps** stand for people: `teach` (the manager answers the open question) and `revoke` (the owner, from /board).

**Undo.** Revert the commits; `learned_answers` stays in the SQLite file unused (migrations never drop a table).

## D13. The decision page /d/<token> and what a decision does (16 December 2026)

**Decision.** The manager decides on `/d/<token>` (`app/d/[token]/page.tsx`, D-N02). Opening the page only reads
(`src/escalation/brief.ts`), so a chat app's link preview or a reload never uses the link up. The one write is
`src/escalation/decide.ts` `decideByLink`, called by the page's server action: in one transaction it uses up the link, records
the decision, carries it out in the mock property system (`src/escalation/execute.ts`) and closes the request; the guest's
`nod_guest_update_<lang>` goes out afterwards (Hinglish on `_en`, D-N14). Approve carries out the suggestion; Change offers the
type's other `offers` from `config/escalation.json`; Decline needs one of the type's `decline_reasons`; Take over closes the
request as `taken_over`, so `check_status` answers `handover: true`. A new question shows an answer box and "Save for future
guests" (ticked) and calls `answerQuestion` (D12). After a decision the page is read-only: the stamp, who decided and when, and
the exact message the guest receives.

**Why.** PRD §3.1 (5, 6), §5.4, §5.5 steps 6–7.

**Choices made here.**
- **Refused on the way = nothing happened.** No free upgrade room, a used or expired link: the transaction rolls back, the link
  stays usable, and the page says what to do next.
- **What each offer does** in the mock: late checkout sets the checkout time (`late_checkout_1300` reads the time from its id);
  upgrades move into the first room above the guest's type that is free for the rest of the stay; waivers and refunds record
  the full or half amount; dinner, discount, credit, taxi and early check-in are one `desk.offer_executed` event.
- **Errors are recognised by a brand, not `instanceof`.** The running desk lives on `globalThis` and is shared by all route
  bundles, each with its own copy of `PmsError`; `isPmsError` / `isPaymentError` work across them (the API functions use it too).
- **Sandbox stays do not count against each other.** `SqlitePms` ignores judge-mode bookings (`judge.code_prefix`) when it works
  out which rooms are taken, so every judge plays against the fictional hotel as seeded plus their own stay.
- **Seed.** The fictional stay NOD-1008 now arrives in two days instead of one, so the deluxe room 301 is free for a two-night
  judge stay and the "AC kharab hai, room badal do" upgrade can be approved.
- **Labels** follow the manager's page language (`messages/*.json`, offers and reasons from `config/lang/<locale>.json`); the
  card's sentences stay English, as on the WhatsApp card. Not indexed (`robots`, `noindex`), no Referer.

**Undo.** Revert the commits. The page has no table of its own; decisions stay in `escalations` and the event log.

## D14. Kipps Contacts on every final request (16 December 2026)

**Decision.** Builds D-N15 (`docs/decisions/D-N15-contacts-core.md`). When a request is final (closed, or expired with nothing
left to decide), `check_status` answers `contact_tag` = `nod:<type>:<outcome>` (pattern in `config/nod.json`
`kipps.contacts.tag`; outcome = the manager's `approved`, `changed`, `declined`, `taken_over`, `answered` for a taught answer, or
`expired`), and `kipps/agent.md` tells the agent to tag the contact with it through the built-in Tag Contact function. After the
guest's update, `src/kipps/contacts.ts` `syncContact` sends the contact's fields (`guest_lang`, `booking_code`, `last_outcome`,
names in config) to `kipps.contacts.update_path`. That path is `null`: spike S5 found no Contacts API answering this key, so each
final request logs `kipps.contact_skipped` (`no_contacts_api`) and tags alone are used (`docs/LIMITS.md`).

**Why.** The selection email makes Contacts and the agent both mandatory; D-N15, PRD §5.5 step 8.

**Choices made here.**
- **The tag travels on `check_status`, not on a call from the server.** Tag Contact is an agent function; the server has no
  endpoint for it. The agent tags when the guest next asks, which is also when the guest reads the result.
- **The attribute update is wired but off.** The adapter, body and events are tested against a fake Kipps; turning it on is one
  config value once the dashboard or the API shows the endpoint. Its body shape is a guess until then and is measured first.
- **No phone number in any event**: the guest's number stays in memory (D-N11); events carry the tag and field names only.
- **/board** links each final request to the Kipps contacts page (`kipps.contacts.dashboard_url`) with its tag
  (`contactLink`); the board itself is P13.
- **Dashboard screenshots stay out of git** (`evidence/kipps-apply/*` ignored except its `README.md`): they can show the
  WhatsApp number (D-N11).

**Undo.** Remove the Tag Contact line from `kipps/agent.md` and `contact_tag` from `check_status`; with `update_path` null the
server makes no Contacts call.

## D15. The follow-up ladder as an n8n flow (17 December 2026)

**Decision.** Builds D-N16 (`docs/decisions/D-N16-n8n-follow-up.md`). `src/followup/outbox.ts` (table `followup_outbox`,
migration 5) and `src/followup/runner.ts` (`ladderEffect`, `dueSteps`); routes `app/api/followup/due` and
`app/api/followup/ack`; flow `n8n/nod-follow-up.json` with `n8n/README.md`; `config/nod.json` `sla.runner` (`"server"`) and
`followup.due_limit`.

**Choices made here.**
- **One effect, two transports.** In n8n mode `src/kipps/effect.ts` runs unchanged with a client whose `sendTemplate` queues;
  nothing about recipients or templates is written twice. Contact updates and every other Kipps call keep the real client.
- **The voice step** queues a call to the primary manager only when `sla.voice_enabled` is on; the server's own call is J9.
- **Ack is first-wins.** A second report for the same step returns `already: true` and logs nothing, so n8n retries are safe.
- **Admin token, 404 without it**, like `/api/learn`; answers are `no-store` because they carry numbers.
- **Node types are measured, not remembered**: `evidence/n8n/node-types.json` was read from the `n8n-nodes-kipps` 1.1.0 and
  `n8n-nodes-base` 3.6.4 packages, and the test checks the flow against it.
- **Templates go through the HTTP Request node**: the official node 1.1.0 never reads its mapped template parameters.

**Undo.** `sla.runner` = `"server"` (default).

## D16. Kipps Contacts as the SAVE step (17 December 2026)

Supersedes: D14 (the attribute update to `kipps.contacts.update_path`, off while no Contacts API was known).

**Decision.** Builds D-N17 (`docs/decisions/D-N17-contacts-save.md`). `src/kipps/contacts-api.ts` (`ensureCustomFields`,
`upsertContact`) and `src/kipps/contacts.ts` (`saveContact`, `syncContact`); called from `lookup_booking`, request opening,
every ladder step (`src/kipps/effect.ts`) and decisions. `config/nod.json` `kipps.contacts`: `enabled` (`false` until the live
write in J6), `paths`, `phone_query`, `body` key names and `fields` (name and type per field). `phone` added as an optional
parameter of `lookup_booking` and `request_action` in `kipps/functions.json`, with a "How to fill" line in `kipps/agent.md`.

**Choices made here.**
- **Upsert by number, compared on digits.** A list answer that ignores the filter still finds the right contact; calls for one
  number run one after another, so two writes at once never create two contacts.
- **A PATCH sends back what it does not change**: the old tags plus any new one, and the old field map merged with the new
  values, in case Kipps replaces lists and maps instead of merging them.
- **Custom fields are created once per process**, only after a successful list; a failed list is retried on the next write.
- **`request_status`** is the request's state while it is open (`sent`, `reminded`, `backup`) and its outcome once final
  (`approved`, `declined`, `answered`, `expired`).
- **Nothing is scheduled when contacts are off or the number is unknown**, so the function answers stay as fast as before.
- **Events** `kipps.contact_saved` / `kipps.contact_failed` / `kipps.contact_skipped` carry the field names, the tag, the step
  and the reason, never the number (D-N11).

**Undo.** `kipps.contacts.enabled` = `false`.

## D17. Kipps Contacts switched on after the first live write (17 December 2026)

**Decision.** `config/nod.json` `kipps.contacts.enabled` = `true`. Two config keys were corrected from the measured API
(OpenAPI document at `/api/schema/` and `OPTIONS` on both paths, read with our key): a custom field's type is sent as `type`
(not `field_type`), and a contact is looked up with `search` (the list documents only `search`, `page` and `page_size`). `tags` (a list of names) and
`custom_fields` (a map of field name to value) were right. The live run (`npm run kipps:contacts-live`,
`tests/live/contacts.live.test.ts`) calls the same `upsertContact` the server uses with one fictional number that is never
messaged: six fields created, contact created, then updated with the first tag and the first fields kept
(`evidence/contacts/live-20261217.json`, number masked). Nothing was deleted.

**Choices made here.**
- **The live check is a vitest file outside the normal include** (`NOD_LIVE=1`), so `npm test` and CI never call Kipps.
- **Tests keep their frozen config** (`tests/unit/kipps-fixture.ts`) but now use the measured key names.
- **No source is set** on new contacts; Kipps shows `CSV`. Adding one is a config change if it matters.

**Undo.** `kipps.contacts.enabled` = `false`.


## D18. The satisfaction question after close (17 December 2026)

**Decision.** D-N18: one 1–5 question per closed request, scheduled in the transaction that closes it, sent once by a server
timer through `nod_csat_<lang>` after `csat.delay_min`, answered through the new function `record_csat`, saved on the guest's
Kipps contact (`csat`).

**Choices made here.**
- **A table of its own** (`csat_surveys`, migration 6) instead of new columns on `escalations`: the escalation store stays as
  it was, and the row holds no phone number.
- **A later answer replaces the earlier one** (a guest who corrects a typo is believed); every answer is an event.
- **Answers that are not one whole number from 1 to 5 are refused** with the ask-again text from `config/lang`, so the agent
  never stores a guess.
- **Failed sends are not retried**: one question, never a reminder.

## D19. The judge-facing README, its pictures and the one-command run (17 December 2026)

**Decision.** The README is written for judges: a quick start in its first screen, the SAVE / ACTION / FOLLOW-UP map, a table
of every Kipps part Nod uses with its true state, numbers taken only from `evidence/`, and a works / not yet table. It links a
judge guide (`docs/JUDGE-GUIDE.md`) that maps each official criterion to files.

**Choices made here.**
- **The logo is the product's own mark** (`docs/img/logo.svg` is `app/icon.svg`), not a generated monogram.
- **Product pictures are captured from the hosted demo**: `/stage` after a full run (desktop) and `/try` on WebKit iPhone 13,
  cropped below the event strip.
- **The n8n canvas is drawn from the flow file** by `scripts/n8n-canvas.mjs`. The official preview component
  (`@n8n_io/n8n-demo-component` 1.0.20) loads n8n's hosted editor in an iframe, which never signalled ready to our page in a
  headless browser, so it rendered blank. Drawing from `n8n/nod-follow-up.json` keeps the picture true to the flow; the PNG is
  a browser screenshot of that SVG.
- **`demo/run.sh` needs Docker only**: random secrets per run, data in a tmpfs, container removed on exit, bash 3.2 syntax.
  `NOD_DEMO_IMAGE` skips the build so an existing image can be checked without rebuilding.
- **English only.** Tracked files are English; the site stays bilingual. The README carries the maker's name and no company
  name.

## D20. The voice call to the duty manager (17 December 2026)

**Decision.** D-N19: the ladder's `voice_call` step phones the primary manager through the Kipps Voice Agent
(`POST /speech/phone-call/`, body keys from `n8n-nodes-kipps` 1.1.0), and the new gated function `voice_decision` records
what the manager said through the same transaction as the decision page. Off in config until a voice number exists.

**Choices made here.**
- **`decideAs` split out of `decideByLink`**: the link check stays where it was; the voice decision reuses the rest, so a
  decision by voice and by page cannot drift apart.
- **Gated functions are served but closed** (`GATED` in `src/kipps/functions/index.ts`): `voice_decision` answers
  `gate_closed` until `sla.voice_enabled` is on, instead of 404, so the voice agent can be set up before the switch.
- **The script is not sent yet**: no measured body key carries call context, so `kipps.voice.body.script` is `null` rather
  than a guessed key.
- **A new credit use `voice_call`** in `guard.stops`, so a call stops above the judge reserve like the live suite.

## D21. /try stays a walkthrough after the conversation API spike (17 December 2026)

**Decision.** PRD §3.1 lets `/try` become a live web chat only if S6 passes. The `/v2` spike failed: the Kipps conversation
API takes a web chatbot id, and Nod Desk is a WhatsApp agent (400 "object does not exist", 0 credits,
`evidence/spikes/S6-v2.json`). `/try` stays the scripted walkthrough and now says on screen that it is not a live chat and why
(`try.replayNote` in `messages/*.json`).

**Choices made here.**
- **No web chatbot copy of Nod Desk.** It would be a second agent with its own prompt and functions to keep in step, judged as
  a different product from the WhatsApp agent; the limit is written down instead (`docs/LIMITS.md`).
- **The label sits under the lead, before the choices**, so it is read before the visitor sends anything; it disappears once
  the run starts, when the steps themselves show what happens.

## D22. The submission form answers live in the repo; personal fields do not (17 December 2026)

**Decision.** `docs/submission/FORM.md` holds the two long answers of the submission form (Problem, How you used Kipps)
between markers, so they are reviewed, checked and versioned like any other text. Email, college and semester are personal
details of the entrant; they stay in the entry record outside the repository, and the form table only says where they come
from.

**Choices made here.**
- **Only sentences with a file behind them.** The table "Where each claim is backed" names the file for every claim. Lines that
  depend on the connected WhatsApp number (approved templates, Tag Contact, the card reaching a phone) are left out, and the
  answer ends with one sentence saying what has only run against a fake Kipps.
- **No unit test count.** No file in `evidence/` records it yet; the offline suite numbers come from
  `evidence/suite/offline-202612161005.json`. The count can return once the final run writes it to `evidence/`.
- **Plain step names in the form** ("Save", "Action", "Follow-up"): the form is read as prose, and the house style rejects
  upper-case words there; the README keeps its SAVE / ACTION / FOLLOW-UP table.

## D23. The live desk /board reads the desk's own tables and shows nothing personal (17 December 2026)

**Decision.** `/board` (PRD §3.1 item 8, §5.10) is a server read of the escalations and events tables (`src/board/read.ts`),
served at `GET /api/board` and polled by the page every `board.poll_ms`. Lanes: waiting for a manager (with the ladder and the
next step's countdown), decided (outcome, seconds from card to decision, Kipps contact tag once final), settled by the desk
(`desk.decided` with kind `auto`). Figures: share settled without a person, median seconds to a person's decision, guest rating
(J7), escalations caught by the offline suite, last credit balance. The H6 delay is measured by `tests/e2e/board.spec.ts`
into `evidence/board.json`.

**Choices made here.**
- **Public page, so no guest name, phone number or guest wording.** A card shows type, room, booking code (fictional stays)
  and the English one-line ask the agent wrote, phone-like digits masked and clipped to `board.ask_chars`.
- **Polling, not a stream** (PRD §5.11): one small JSON every 2 s; a failed poll keeps the last board and says so.
- **Suite recall is bundled at build time** from the newest `evidence/suite/offline-*.json` (the container has no `evidence/`);
  a unit test fails when a newer suite file is committed and the import was not moved.
- **Credits show «–» with the reason** while the API has no wallet endpoint (`evidence/credits.json`); no estimate.
- **The admin «undo a taught answer» control is not on this page**: it needs the admin token and belongs on a page that
  asks for it; `/api/learn` already does this.
- Lane and log lengths, scan size and ask length are in `config/nod.json board`.

## D24. The home page states how live each Kipps part is, and draws its numbers from evidence/ (17 December 2026)

**Decision.** `/` drops the work-in-progress strip and the five-step recap. It now shows the problem, save / action / follow-up,
the judge's links, one table of Kipps parts with their state (`data/demo.json` `build`), the route of one request, the suite
results and questions.

**Choices made here.**
- **Two reds in the table mean different things in words.** "Live" is for parts that answered for real (functions, contacts);
  the agent is "Set up": its number is connected, but no guest conversation has been measured (`evidence/whatsapp.json`).
- **The suite figures and the board delay are computed** from `evidence/suite/` and `evidence/board.json` at build time; the
  ladder minutes come from `config/nod.json`. A test ties the page to the suite file the live desk uses.
- **The WhatsApp chat link is a runtime value** (`NOD_WA_NUMBER`), so the number stays out of git (D-N11). It stays unset until
  a live chat has been measured: a link to a chat nobody has tested would be worse than none.
- **The architecture is drawn in HTML**, not the English SVG, so it reads at 320 px and in Malay.

## D25. What the Kipps dashboard holds is read back by the API, not from screenshots (17 December 2026)

**Decision.** `npm run kipps:status` reads the WhatsApp template list and the agent list (two GETs, no credits) and compares
them with `kipps/` in `src/kipps/apply-status.ts`. The result is `evidence/templates.json`; a unit test keeps it
in step with the template files and functions. The live WhatsApp test waits for `ready_for_live_test`.

**Choices made here.**
- **Only names, languages, categories and review states are kept.** The agent answer also carries the number, function URLs
  with the path secret and tokens; nothing else is copied or printed.
- **Built-ins are found by function-name pattern** (`config/nod.json` `kipps.built_in`), because the dashboard names them
  itself (`assign_to_human_agent`, one `tag_<…>` per tag).
- **The reading sits next to `evidence/whatsapp.json`**, not in `evidence/kipps-apply/`: that folder holds dashboard
  screenshots, which can show the number, and only its README is tracked.
- **Submitting templates stays a dashboard step** (`kipps/APPLY.md` step 7): the developer API has no documented create call.

**Undo.** Delete the script and the reading; `kipps/APPLY.md` screenshots remain the record.

## D26. The demo-day deck is generated, and its numbers are checked against evidence (17 December 2026)

**Decision.** The six demo-day slides are data in `deck/kandungan.json`; the house deck engine turns them into
`deck/index.html` and `docs/deck.pdf`, with `deck/JANA.json` holding the sha256 of the inputs and the PDF. Each number on a
slide must appear in one of the listed sources (`README.md`, `evidence/suite/…`, `evidence/templates.json`,
`evidence/whatsapp.json`, `evidence/contacts/…`), or the build fails. The three-minute talk is `docs/PRESENTATION.md`; the
phone session for the video is `docs/OWNER-SESSION.md`.

**Choices made here.**
- **Six slides: a cover and five content slides** (problem, save/action/follow-up, Kipps parts, escalation evidence, limits).
  The engine requires a closing "what's next" slide, so the limits slide is that slide.
- **Tokens come from `app/tokens.css`**; `deck/fon.css` adds only the embedded product fonts and maps the deck accent to the
  brand red, because the site's `--accent` is the soft tint.
- **Limits are stated on a slide**, in the same words as the README table: templates not approved, no WhatsApp guest chat
  measured, voice switched off.
- **The phone session falls back to judge mode** while the templates wait for approval: the decision link arrives in the guest
  chat, so the flow can be recorded without the manager template.

**Undo.** Delete `deck/` and `docs/deck.pdf`; the talk can run from `/stage` alone.

## D27. Tamil is the second Indian language, from a file like the others (17 December 2026)

**Decision.** Guests who write Tamil script get `guest_lang` `ta`. Every sentence the server gives them comes from
`config/lang/ta.json` (same keys as `en.json`), and the follow-up and satisfaction templates `nod_guest_update_ta` and
`nod_csat_ta` are generated from it by `npm run kipps:kb`. Both fictional properties list `ta` in `guest_languages`. The agent
instructions name Tamil in the reply rule, the safety rule and the `guest_lang` values.

**Choices made here.**
- **Text written by hand and stored, not translated by the server** (D-N3, D-N10 stand).
- **Four suite scenarios in Tamil**: two that must reach a manager (late checkout to 15:00, smoke) and two the desk settles
  alone (checkout at noon, the wifi answer). The suite grows from 40 to 44; needs-info and teach-once keep their four.
- **The Tamil templates follow the same approval path** as the others (`kipps/APPLY.md` step 7); none of the nine is
  submitted yet (`evidence/templates.json`).

**Undo.** Remove `ta` from `kipps.template_langs`, `csat.template_langs` and `guest_languages`, delete `config/lang/ta.json`,
its two templates and the four scenarios.

## D28. Taught answers are undone on their own page, /board/learned, behind the admin token (17 December 2026)

**Decision.** PRD §5.6 lets the owner undo an answer a manager taught once. `/board` links to `/board/learned`, which asks for
the admin token (`NOD_ADMIN_TOKEN`), lists every taught answer from `GET /api/learn` (question, answer, who taught it and when,
in use or undone) and gives each answer in use an undo button that calls `DELETE /api/learn/<id>`. An undone answer stays
listed, struck through, and the next guest with that question goes to a manager again (`tests/e2e/learned.spec.ts`).
Menindih: D23 "Choices made here" bullet that placed the undo control off the board without naming a page.

**Choices made here.**
- **The token lives in the tab (sessionStorage) and only in an `Authorization` header**, never a URL or cookie; «Forget the
  token» clears it. A wrong token gets the same 404 as an unknown path, and the page says it was not accepted.
- **The page holds no data until a token is accepted**, is `noindex`, and sends no referrer.
- **No new API**: the routes from P11 already did the work; this is only the screen for them.

**Undo.** Delete `app/(site)/board/learned/`, `components/product/learned-answers.tsx`, the `learned` block in `messages/*.json`
and the link on `/board`; the API keeps working with a Bearer header.

## D29. One hourly host cron watches the demo until the results, purges judge text once, then removes itself (17 December 2026)

**Decision.** PRD M2 asks for an hourly check of the live URL until Wednesday 23 December, and §5.11 for the judges'
transcripts to be deleted on Wednesday 30 December. `scripts/monitor.mjs` does both from one crontab line marked
`# NOD-MONITOR # ENTRI:2026-kipps-ai-developer-hackathon-season-2-whatsapp-k TAMAT:2026-12-31`. Until `watch_until` it reads
`/api/health` and appends one line to `state/monitor.jsonl` (HTTP code, ok, version, the credit balance the budget guard last
read, waiting requests); after `alert_after_failures` failures in a row it sends one warning through the host's notify
command, and one note when the site answers again. From `purge_at` it calls the new `POST /api/admin/purge` (admin token from
`state/nod.env`), which blanks the text guests typed (`guest_text`, `ask_en`, `tried`, and every key of `fields` not listed
in `config/retention.json` `keep_fields`), the template slots of every follow-up, and the question and answer of every taught
answer (revoking it), then deletes its own crontab line. Every date, path and alert text is in `config/monitor.json`.

**Choices made here.**
- **Plain node, no dependencies**: cron runs the host's `/usr/bin/node` (v18), so the script is `.mjs` with global `fetch` and
  is tested under node:test on both versions (`tests/monitor.test.mjs`).
- **The purge is a route on the server, not a database edit from the host**: the container owns the database (read-only image,
  `nod-data` volume); the route uses the same transaction helper as every other write and logs `retention.purged` with counts.
- **`fields` is purged by allow-list, not by deny-list**: the required fields in `config/escalation.json` mix structure
  (`booking_code`, `amount`, `currency`, `severity`, `topic`, times, picked options) with what the guest typed (`question_en`,
  `issue`, `reason`, `ask`, `location`). The board falls back to `question_en`/`issue`/`reason` when `ask_en` is empty, so a
  deny-list that missed one key would leave judge text on the board. Only `keep_fields` survive; a key added later is wiped
  until someone lists it.
- **Follow-up slots are wiped and a still-waiting follow-up is closed** (`ack_status` failed, detail `purged`): its slots copy
  the ask, and sending it empty would be worse than not sending it.
- **Taught answers lose their answer too**: the answer was typed by whoever acted as duty manager, during judging that is a
  judge, so it is the same kind of text as the question.
- **No numbers to purge**: guest numbers are never stored (D-N11); the shape of each request (type, priority, state, times)
  stays so the board's counts still add up.
- **The credit balance comes from `/api/health`**: Kipps has no wallet API (the dashboard shows it), so the line holds the guard's
  last reading, or null.
- **The judge credit reserve stays locked until 3 January 2027** (`config/budget.json`), past the purge, so a late judge test
  never meets a spent wallet.

**Undo.** `crontab -l | grep -v '# NOD-MONITOR' | crontab -`; delete `scripts/monitor.mjs`, `config/monitor.json`,
`app/api/admin/purge/`, `src/retention/`, `config/retention.json`.

## D30. Templates follow the Kipps form: English and Hindi, three manager cards, a fix check (17 December 2026)

**Context.** The Create Template form in the Kipps dashboard offers English (US) and Hindi only, so the Malay and Tamil guest
templates could never be submitted. Meta reviews each template once and keeps its name for good; a long card with eight
variables is the kind it most often sends back, and the planned «Is it working now?» follow-up had no template at all.

**Decision.**
- **Guest and satisfaction templates in English and Hindi** (`kipps.template_langs`, `csat.template_langs`). Malay and Tamil
  guests get the English template; the agent still replies in their language. Their files stay in `kipps/templates/` with
  `"submittable": false` (`kipps.draft_langs`, `csat.draft_langs`), and `npm run kipps:status` leaves them out.
- **Three manager cards go to review at once**: the eight-slot card (link in the text), the same card with quick replies, and
  `nod_manager_card_short_en` with five slots and the link token as a dynamic URL button (`card.short`). `card.template`
  names the one the server sends; `card.full_template` names the eight-slot card. Whichever card Meta approves first is
  chosen by editing `card.template`, no code change. The short card's button parameter goes in `template_components`, which
  the send-template schema lists without a shape; the first live card is the test.
- **Fix check templates** `nod_fix_check_en` / `_hi`, with Yes / No quick replies from `config/lang/<lang>.json`
  (`fix_check`). Every language file carries the text so the files keep the same keys; the timer that sends it comes later.
- **`kipps:status` records the language code and category Meta holds** (`live_language`, `live_category`) and lists any
  template Meta moved to another category in `templates_recategorised`: that one is rewritten as Utility under a new name.

**Undo.** Set `card.template` back to `nod_manager_card_en`; put `ms`/`ta` back in `template_langs` and empty the draft lists;
delete `card.short`, `fix_check` and the `fix_check` texts; run `npm run kipps:kb`.

## D31. The live run is planned as data and read back from a function call log (17 December 2026)

**Context.** The offline suite proves the desk answers correctly when it is called. It cannot show whether the Kipps agent calls the
right function on real WhatsApp messages; another entry reported its agent skipping calls. That rate decides whether a server-side
fallback is needed, so it has to be measured early, before the two-phone owner session.

**Decision.**
- **The plan is `config/live-run.json`**: 20 guest lines taken word for word from suite scenarios (5 each in en, hi, hi-Latn, ms),
  judge mode first, five that must reach the duty manager, a person requested last (the agent stops replying after it).
  `docs/LIVE-RUN.md` lists them; a test keeps the page, the plan and the suite in step.
- **Nod records every API function call** in a new `function_calls` table (migration 7, additive): function, status, result word,
  booking code. No guest text or number, so the judge data purge has nothing to clear there. The board does not read it.
- **The reader** (`npm run live:read`, `src/live/`) reads the conversation with `GET /integrations/whatsapp-conversation-by-number/`
  (measured shape: `results[].messages[]` with `role`, `content` and zone-less UTC `created_at`; the phone filter was not applied,
  so the conversation is picked by number on our side) and a copy of the server database. A call counts for a message when it falls
  between that guest line and the next one, with `window_slack_s` for clock skew. Output: `evidence/live/<YYYYMMDD>.json`.
- The result goes to evidence only after the run; until then no live rate is claimed anywhere.

**Undo.** Delete `src/live/`, the script, the config and the page, and the `recordCall` line in `runFunction`. The table stays
(migrations never drop tables) and is harmless.

## D32. The guest's contact carries a stage and, while a manager is asked, an assignee (17 December 2026)

Menindih (in part): D-N17 «the six custom fields» — a seventh field, `stage`, is added; `request_status` stays as it was.

**Context.** The idea sheet asks for «a stage change on the contact». A free-text `request_status` cannot be filtered or sorted
in the Kipps contacts list; a `single_select` field can (the published schema lists `single_select` with an `options` array, and
its contact filter offers `equals` / `not_equals` on it). The schema also has `GET /api/v1/contacts/contacts/assignees/` and an
`assignee` key on a contact, so the contact can name who is on it while the hotel decides.

**Decision.**
- **`stage` (single_select)** with the options `new, in_progress, waiting_manager, decided, closed, reopened`, created with
  the other fields by `ensureCustomFields` (options sent under `body.field_options`). Written on every save: `new` when
  `lookup_booking` finds a stay, then one stage per request state from `kipps.contacts.stage.by_state`; an expiry that leaves
  the request with a person is `stays_open`. `reopened` is reserved for a request opened again (follow-ups, JG8).
  The schema refuses a stage that is not an option and a state without a stage.
- **Assignee** while the stage is in `assignee.on_stages` (`waiting_manager`): the org member named `assignee.member`, or the
  first one Kipps lists when it is empty. The list is read once per process; a refused list is asked again next time. No member
  = the contact is saved without one and `kipps.contact_saved` says `assignee: no_member` or `unavailable`.
- Code: `src/config/contacts-schema.ts`, `src/kipps/contacts-stage.ts`; tests `tests/unit/contacts-stage.test.ts`.
- Not measured yet: the member list gives integer ids while a contact's `assignee` is a UUID in the schema. The live run
  (JG6b) records what Kipps accepts; until then no page claims an assignee.

**Undo.** Remove `stage` from `kipps.contacts.fields` and the `stage` / `assignee` config blocks, and the two calls in
`saveContact` / `requestValues`. The field already made in Kipps stays and is harmless.

## D33. The contact stage is measured live; the assignee id Kipps lists is the one it accepts (17 December 2026)

Closes the open point in D32 («Not measured yet»); D32 is not edited.

**Measured** (`evidence/contacts/live-20261217-stage.json`, `tests/live/contacts-stage.live.test.ts`, the J6 fictional
contact, never messaged): `ensureCustomFields` created `stage` as `single_select` with its six options; the assignee list
answered 200 with one member whose `id` is a string; a PATCH carrying that id with `stage: waiting_manager` was accepted, and
the contact read back as `waiting_manager` with an assignee, then as `decided` after the next save. So no id conversion is
needed and the code stays as D32 wrote it. The live test still retries the write without an assignee if it is ever refused,
so a change on the Kipps side would show in the evidence as a second write.

**Pages.** README, `/` and the must-show row now cite the stage evidence and say «seven custom fields».

**Undo.** As D32.

## D34. A fix check after an approved fix, and a No or a low rating reopens the request (17 December 2026)

**Context.** The idea sheet asks for at least two automated follow-ups, time- or event-based. The guest had one event-based
follow-up (the rating, D-N18) and the time-based ladder. Nothing sent a request back to a manager when the fix did not work.

**Decision.**
- **Fix check.** When a manager's decision carries out one of `fix_check.on_offers` (an upgrade or a repair tonight), the
  transaction that closes the request also schedules «Is it working now?» `fix_check.delay_min` later (30; judge mode's fast
  clock shortens the minute). The table `fix_checks` (migration 8) shares its first columns and its send path with
  `csat_surveys`: `src/followup/questions.ts` (schedule, claim, finish) and `src/followup/ask.ts` (send what is due, once, also
  after a restart; no number in memory = skipped). The guest taps Yes / No on `nod_fix_check_<lang>`; the agent passes it to
  the new function `record_fix_check` (any language's button label is accepted).
- **Reopen.** A No, or a rating at or below `reopen.csat_at_or_below` (2), reopens the request once
  (`src/followup/reopen.ts`). The state machine keeps `closed` final: a NEW request opens with the same type, guest and
  fields, `fields.reopened_from` = the first id, dedupe key `reopen:<first id>` (a second No or low score finds it and stops),
  priority from `reopen.priority` (one step up, P0 kept for safety). Its card's «Need» slot says «reopened» and «Tried» starts
  with why it came back, then the first attempt, so the card's word limit cuts the attempt before the reason. The offer that
  did not work is not suggested again. The contact stage reads `reopened` while the manager is asked
  (`assignee.on_stages` includes it).
- Texts: `config/lang/*.json fix_check` (thanks, reopened, ask again) in en, hi, ms and ta; card words in `config/nod.json reopen`.
- Suite: category `followup`, one English (fix check No) and one Hindi (rating 1) scenario, with pseudo-steps `approve`,
  `wait` and `card` (`tests/scenarios/run.ts`). 46 of 46: `evidence/suite/offline-202612171836.json`.

**Not live yet.** `record_fix_check` is not on the Kipps agent (`evidence/templates.json` lists it missing) and the
templates are pending review; the reading of 17 Dec 18:33 UTC shows `nod_guest_update_en` / `_hi` recategorised to
MARKETING by Meta, which KJ11 answers with new UTILITY names (a separate slice).

**Undo.** The schema refuses an empty `fix_check.on_offers` and a threshold below 1, so turning it off is a code change: drop the
`scheduleFixCheck` call in `src/escalation/decide.ts` and the `reopen` call in `src/kipps/functions/csat.ts`, and
`record_fix_check` from `FUNCTIONS`. The `fix_checks` table is harmless left in place.

## D35. A reopened request is one step up unless it is already P1 or P0 (17 December 2026)

Overrides: D34 (the «one step up» wording of the reopen priority).

- **What changed.** `reopen.priority` maps P3→P2 and P2→P1; P1 and P0 stay where they are. A room move for AC, water or a
  leak is already raised to P1 by `config/escalation.json`, so its reopen stays P1: what changes for the manager is the
  «reopened» need and the first attempt in «Tried», not the priority. The public texts said «at a higher priority», which was
  not true on that path; `messages/*.json followupsHow`, `kipps/functions.json record_fix_check` and the changelog now say
  «one step up in priority unless it is already P1 or P0».
- **Why not a shorter ladder for a reopened P1.** It would add a second timing rule for the same priority on the one path
  the suite covers least; the card already says the request came back and why. Left for after the judging if a manager
  asks for it.
- **Tests.** `tests/unit/fixcheck.test.ts` «reopen boundaries»: a score equal to `reopen.csat_at_or_below` reopens and one
  above it does not (both read from config), and a P2 room move (reason outside the raise list) comes back at
  `reopen.priority[P2]`, which differs from the first. Pinning the reopened priority to the first one, or moving the
  threshold in code, turns them red.
- **Undo.** Revert the texts; the mapping itself is unchanged.

## D36. A manager pulls the waiting cards from the bot; S1 is measured on every call (17 December 2026)

- **Context.** A pushed card (`send-template` or the built-in Send WhatsApp Notification) needs an approved card template;
  none of the three is approved yet (`evidence/templates.json`). A manager must be able to decide without one.
- **Decision.** A new ungated API function `manager_inbox(phone)`: when `phone` matches the manager list (D-N11) on digits, it
  answers with every request `isDecidable` lists, oldest first, at most `config/nod.json manager_inbox.max_cards`, each with
  a decision link signed for that manager (the same `/d/` page and signature as the card). Any other number gets
  `not_manager`, a call without one `no_phone`, and nothing about other guests. The manager starts the chat, so no message
  goes to anyone who did not write first. The texts are in `config/nod.json`, in English like the card.
- **S1.** Whether the agent can pass the sender's number is spike S1 (PRD §6). Migration 9 adds `function_calls.sender`:
  `none`, `manager` or `other`, never the number. `npm run s1:read` writes `evidence/spikes/S1.json` from a copy of the
  database. S1 failing leaves the decision link in judge mode and `/board` as the paths, as before.
- **Why not trust a typed name.** A money decision must not rest on text anyone can type (D-N2); the number the agent passes
  is compared with the list, and the link it returns is the same signed, single-use link as on the card.
- **Tests.** `tests/unit/manager-inbox.test.ts`: a listed manager gets the link, a guest and a call without a number get
  nothing, the cap and the count of the rest, and the sender class per call without the number.
- **Undo.** Remove `manager_inbox` from `FUNCTIONS` and `kipps/functions.json`; the `sender` column can stay (nullable).

## D37. The hourly monitor also checks that the rented WhatsApp number is still connected (17 December 2026)

- **Context.** The bot's WhatsApp number is rented: the SIM is not ours, and the number can drop off the Kipps organisation
  without warning. The site health check (D29) would stay green while every guest and judge message went unanswered.
- **Decision.** While it watches, `scripts/monitor.mjs` also sends one read-only GET (no credits) to the Kipps template list,
  `config/monitor.json whatsapp.path`, with the key from `state/kipps.env`. That endpoint answers 404 «WhatsApp integration
  not found for the organization.» once the number is gone. 404 (`whatsapp.lost_status`) warns once through `notify.sh`; a
  later 200 tells once that it is back. 401, 5xx and timeouts are logged as unknown and neither alert nor clear the state,
  so a bad key or a Kipps outage does not raise a false «number lost». No key on the host = no request.
- **Why this endpoint.** The integration endpoint (`/integrations/whatsapp-user/`) returns the number and the Meta access
  tokens to an API key; the template list returns neither, and only the HTTP code and the template count are kept.
- **Tests.** `tests/monitor.test.mjs`: 200 → 404 → 404 → 200 gives one warn and one info, the log rows hold only
  `http`, `ok`, `templates`, and the key, a token and a number in the fake answer never reach the log; 401, 500 and no
  answer do not alert and do not clear a lost number; without a key nothing is asked. The two alert tests are red on the
  previous monitor.
- **Not done here.** Setting the WhatsApp two-step PIN and reading the rental end date are dashboard and phone steps, kept
  as a delegated task outside the repository.
- **Undo.** Delete `whatsapp` from `config/monitor.json`; the monitor then skips the check.

## D38. The agent reads the guest's Kipps contact through a function, not a broad built-in (17 December 2026)

- **Context.** Until now Nod only wrote to Kipps Contacts (D-N17, D32). A returning guest was asked again for what the hotel
  already knew. Kipps offers built-in ways for the agent to read contacts: Manage Contact with «Allowed Fields for AI», and
  Find Contact by Field, which «looks up stored information about the customer using a value they give».
- **Decision.** A new ungated API function `guest_context(phone)`, called once at the start of a chat (agent rule 12). The
  server reads the contact for that number (`GET contacts?search=`, compared on digits) and answers only the fields in
  `config/nod.json kipps.contacts.read.fields` (room, guest_lang, stage): `returning`, `new`, `unknown` (contacts off or
  Kipps refusing) or `no_phone`. The schema refuses the booking code and the rating in that list, so anything private still
  waits for `lookup_booking` (code and last name). The event `kipps.contact_read` holds the result and field names only.
- **Why not Find Contact by Field.** One value the guest gives returns every field of the contact; looked up by booking code
  it would skip the last-name check. It stays off; noted for the feedback to Kipps.
- **Measured.** `npm run kipps:context-live` saves a made-up stay on the J6 fictional contact (never messaged) and reads it
  back through `guestContext`: returning with room, language and stage, no booking code, about 1.5 s; a never-saved
  fictional number reads as new (`evidence/spikes/S9-contact-read.json`). The built-in Manage Contact path and a WhatsApp
  chat are not measured yet (dashboard step on the agent, kept outside the repository).
- **Tests.** `tests/unit/guest-context.test.ts`: only the configured fields come back and never the booking code, a narrower
  list answers less, unknown or empty contacts are new, no number / contacts off / a refusing Kipps give no guess, the
  number is in no event, and the schema rejects `booking_code` and `csat` in the read list.
- **Undo.** Remove `guest_context` from `FUNCTIONS`, `kipps/functions.json` and agent rule 12; nothing is stored by it.


## D39. The judge chat is one link and one QR code, on the home page and the live desk (17 December 2026)

**Decision.** `lib/qr.ts` turns the `wa.me` link (from `NOD_WA_NUMBER`, D-N11) into one SVG path with `uqr` (MIT, no
dependencies), drawn on the server in the page's own ink and paper colours, with a four-module quiet zone. `/` shows it inside
the WhatsApp row of the judge list; `/board` shows a short block above the desk: send «judge mode», ask for a room change, decide
it as the manager. Nothing appears while the number is unset.

**Choices made here.**
- **The QR shows from 768 px up only.** A judge on a laptop scans it with the phone they will chat from; on a phone the link
  itself opens WhatsApp, and a code on the screen you would scan with is useless.
- **On `/` the code is hidden from screen readers**: it sits inside the link it repeats. On `/board` it stands alone and
  carries a label.
- **The e2e suite starts a second server** with a fictional 555-01xx number (built from parts, so no phone-shaped literal is in
  git). The first server keeps the default, so both states are tested: no number = no link, no code; a number = link and code.
- **The number stays unset on the live site** until a real chat has been measured (D24); setting it is one line in
  `state/nod.env` and a restart, no build.


## D40. The manager's voice call has three routes in config, because no outbound-call path is published (17 December 2026)

**Decision.** `kipps.voice` holds `routes` (each a path, a plain-words `source` and a JSON body template) and `route`, the one
the ladder's `voice_call` step uses. The body template may hold `{voicebot}` `{campaign}` `{to}` `{manager}` `{room}` `{ref}`
`{script}`; any of them that a route uses and that is empty when the call is due means not configured: no call, one
`voice.call_skipped` event. The schema lives in `src/config/voice-schema.ts` (the main schema file stays under 300 lines).

**Measured.** `npm run kipps:schema` reads the public schema (no key, no credits) into `evidence/spikes/S10-voice-routes.json`:
64 paths, nine under `/speech/`, none of them a call; `/speech/phone-call/` and `/speech/outbound-sip-call/` are not listed;
`POST /campaign/webhook/{campaign_uuid}/inbound/` is, with a body of one contact object; the contact `source` enum names
`WEB_CALL`.

**Choices made here.**
- **`phone_call` stays the chosen route**: it is the official node's call and keeps the J9 body unchanged. Nothing rings
  until `sla.voice_enabled` is on and a voice agent exists, so the choice is changed by config after one live call per route.
- **`sip_call` body keys come from the schema's `PhoneCall` model** (`to_phone_number`, `room_name`, `call_origin`); the path
  itself is not in the schema. Said in its `source` so nobody reads it as documented.
- **`flow_webhook` sends the contact** (`phone_number`, `first_name`, custom fields `nod_ref` and `nod_call_script`) to a
  Kipps workflow whose voice-call node rings that contact. It needs `campaign_id`, not `voicebot_id`; the workflow is JG13's.
- **The browser web call (`WEB_CALL`)** is the video's fallback when no voice number is bought: a dashboard step, not code.
- **Events carry the route**, never the number (D-N11).

**Undo.** Set `route` back to `phone_call` (the J9 body is byte for byte the same); removing a route is one config edit.


## D41. The manager-no-answer flow lives in the Kipps workflow builder, kept as code (18 December 2026)

**Decision.** One Kipps workflow builder campaign, `nod-manager-no-answer` (KJ14: the only flow; webhook trigger only, no
contact list or import, recipients are the server's manager list). Its graph is kept as code in
`kipps/flows/nod-manager-no-answer.json` with `{campaign}` `{secret}` `{agent}` `{number}` `{voicebot}` slots;
`npm run kipps:flow` finds or creates the campaign, patches its settings, fills the slots from the org, asks
`workflow/check`, saves the graph when it can be saved, reads it back and writes `evidence/flow/nod-manager-no-answer.json`
(kinds, names, settings, connections; ids only as set / unset). It never starts the campaign or calls its webhook.
`scripts/kipps-flow-canvas.mjs` draws `docs/img/kipps-flow.svg` from the file and the evidence (a drawing, not a dashboard
screenshot: the builder needs a dashboard login).

**Measured (17 Dec 23:1xZ, own org, 0 credits).** The step kinds are not published; `workflow/check` named them: an unknown
kind is «not a known kind of step»; `apiTriggerNode` (API / Webhook) and `contactTriggerNode` are triggers; `whatsappNode`
takes `templateName` and ends as sent, delivered, replied or failed; `callNode` takes a voice agent and a static delay
(the global workflow templates show `delayType` / `delayMinutes`). Check after saving: can save, cannot start, one issue
(no voice agent in the call step). A POST or PATCH with `campaign_goal` over 50 characters answers HTTP 500 (50 → 200,
51 → 500), not a 400; the flow file keeps `campaign_goal_max` and the script refuses before calling. The webhook without
credentials answers 401.

**Choices made here.**
- **The campaign id is in `config/nod.json` (`kipps.voice.campaign_id`).** It is not a credential: the inbound webhook
  answers 401 without one. The webhook secret is read from Kipps at run time and never written.
- **Reminder template `nod_manager_card_short_en`** (≤ 5 variables, KJ11); parameter mapping inside the flow is not measured.
- **The call follows delivered or failed**, not replied; the builder has no «no reply» ending (LIMITS says what that means).
- **`route` stays `phone_call`** (D40); J19 picks the route from one live call each, and only then can this flow start.

**Undo.** Set `kipps.voice.campaign_id` to `""` (the `flow_webhook` route then reports not configured). The campaign stays in
Kipps unstarted (nothing is deleted from Kipps — house rule).

## D42. The Kipps bugs in the feedback file are re-run by a script, not remembered (18 December 2026)

**Context.** `docs/KIPPS-FEEDBACK.md` goes to Kipps and to the judges. Three of the bugs met while building (voice paths missing
from the schema, a tags PATCH that replaces the list, HTTP 500 for a long campaign goal) were seen once, in passing.
**Decision.** `npm run kipps:bugs` (`scripts/kipps-bugs-recheck.mjs`) runs each once in our own org and writes
`evidence/spikes/S11-kipps-bugs.json`: a schema GET without a key; a PATCH of one tag on the fictional J6 contact (never
messaged) and the old tags put back; a goal of max and max+1 characters on the unstarted flow campaign and the flow file's
goal put back. No message, no credit. Rows 10 to 12 of the feedback file cite it; rows 13 (template form languages) and 14
(Find Contact by Field) are dashboard readings and say so, and row 14 says it was not run.
**Measured 18 December.** Phone-call and SIP-call paths not in the 64-path schema, webhook listed; PATCH `tags: ["nod:recheck"]`
left only that tag (two gone), restored; goal of 50 characters 200, 51 characters 500 without a field error, restored.
**Undo.** Delete the script and its `package.json` line; the evidence file stays as a dated reading.

## D43. The guest status template gets a new name after Meta filed the old one as Marketing (18 December 2026)

**Context.** The reading of 17 Dec 18:33 UTC (commit a92bd9a) shows `nod_guest_update_en` and `nod_guest_update_hi` filed as
MARKETING by Meta, though submitted as Utility. Meta keeps a template name for good, so the category cannot be fixed by an edit.
A Marketing template costs more per message and is held to opt-in rules a request update should not need.

**Decision.** KJ11: the server's guest template is now `nod_request_status_<lang>` (`config/nod.json kipps.guest_template`).
Its body is about one request and nothing else: «Your request {{1}} has a new status: {{2}}. We will message you here again if
anything changes.» The old closing line invited any further reply, which reads as general engagement; the new one only promises
the next update on the same request. Hindi, Malay and Tamil follow the same shape in `config/lang/*.json`; Malay and Tamil stay
drafts. `npm run kipps:kb` now removes a template file config no longer builds, and `--check` names it. The `/stage` replay
lines in `data/demo.json` use the same wording.

**Check.** `tests/unit/apply-status.test.ts` asks the committed reading to show no recategorised template the server still sends
(red on the reading before this change). Reading 18 Dec 01:33 UTC: four pending (satisfaction and fix check), five not
submitted (three manager cards, the two new status templates); the old pair is listed under `templates_unknown`.

**Undo.** Set `kipps.guest_template` back to `nod_guest_update_{lang}`, restore the four `config/lang` lines and run
`npm run kipps:kb`. The old names are still on Meta's side; nothing there was deleted.

## D44. Guest notice with the request id only; the short card carries the link in its text (18 December 2026)

**Context.** Reading of 18 Dec 02:01 UTC (`npm run kipps:status`): the D43 pair `nod_request_status_en` / `_hi` was filed as
MARKETING the moment it was submitted, like `nod_guest_update_*` before it. Both pairs had a second slot holding a whole
sentence (the update text); the one-slot templates (`nod_csat_*`, `nod_fix_check_*`) stayed UTILITY. The same session's
dashboard report: the eight-slot cards were refused with HTTP 400 «Params Words Ratio Exceeds Limit», and the short card's
dynamic URL button was refused with «BUTTONS is missing expected field(s) (example)» because the Kipps Create Template form
has no example field for it. All nine agent functions were present; Send WhatsApp Notification still waits for an approved card.

**Decision.** Menindih: D43 (guest template body), KJ11 (short card URL button; unused short-card slots may be empty).
- Guest template `nod_request_notice_<lang>`, one slot: «There is an update on your request {{1}} from the hotel front desk.
  Reply to this message to read it.» The server sends the request id only; the guest's reply reaches the agent, which calls
  `check_status` (agent rule updated) and gives its `reply`. A manager's answer to a new question is kept on the request
  (`fields.answer_en`, blanked by the purge) so `check_status` can read it. `config/checks.ts` refuses a `guest_update` body
  with any slot but `{{1}}`.
- Short card: three slots (`need`, `room`, `link`), the link in the text, about 45 words; the button card is the same text
  with quick replies. `card.short.button` stays optional in the schema (link in a slot or in a button, exactly one, checked).
  `card.template` now names the short card. The eight-slot card's file is kept with `"submittable": false`
  (`card.full_submittable`).
- H3 holds for every card: all eight slots must be filled before any card goes out, because the page it links to shows them.

**Check.** Unit tests: the notice carries `[id]` only and `check_status` gives the update (red on the old send path); a
learned answer reaches the guest through `check_status`; the config check refuses a second slot or a link in two places;
`tests/kipps.test.mjs` asks ≥ 8 words per slot of every submitted card. The committed reading lists the new names as not
submitted.

**Undo.** Set `kipps.guest_template` back to `nod_request_status_{lang}`, `card.template` to `nod_manager_card_en`, restore the
short card's button in `config/nod.json`, the four `config/lang` bodies and run `npm run kipps:kb`.

## D45. The demo video is built from real screens before the live run, and its opening is swapped afterwards (18 December 2026)

**Context.** The video must exist before Saturday 19 December 21:00 MYT; the WhatsApp guest run (`docs/LIVE-RUN.md`) and the
template approvals are still waiting on the Kipps account. A video that waits for both risks having no video at all.

**Decision.** Build the video now from screens that are already true: the hosted stage replay and `/try` (captured by
`scripts/video-shots.mjs`, 1440×810 drawn at 1920×1080), the Kipps dashboard screenshots in `evidence/kipps-apply/` (URLs
masked), and the `docs/img` diagrams. Every narration line in `video/skrip.json` names its source file; the replay is labelled
on screen for the first 20 seconds and the hotel is called fictional. The first 30 seconds (problem, Nod's answer, name card
with URL) stand alone for the ceremony cut. Once a live WhatsApp run is recorded, only the `buka`/`nod` scenes and their two
narration lines change; the rest of the film keeps its timings (`video/filem.json`). The mp4 stays out of git.

**Check.** `pakej video bina` (Hyperframes check passes) and `pakej video akhir` + `ukur` (length = audio length, loudness,
true peak) on the rendered file; `docs/submission/VIDEO-SCRIPT.md` lists each scene, its screen and its proof file.

**Undo.** Delete `video/` and `scripts/video-shots.mjs`; nothing in the product reads them.

## D46. The demo video runs 4:07 so it covers the whole setup, not only the happy path (18 December 2026)

**Context.** The first cut (D45) ran 2:35. The rules ask the video to explain the complete setup, UI and backend, and our plan
aims for four minutes or more with at least 30 seconds of margin under the 5:00 limit. The draft skipped parts the judges score:
the human handover, what the agent reads back from a contact, the fix check and reopen, the manager's pull path, taught answers,
the timers that survive a restart, and how to try Nod.

**Decision.** Nine narration lines are added (`video/skrip.json`), each tied to a file in its note and in
`docs/submission/VIDEO-SCRIPT.md`; every new frame is an existing real screen (hosted pages already captured by
`scripts/video-shots.mjs`, and the masked Kipps dashboard capture of `manager_inbox` from `evidence/kipps-apply/`). The first
30 seconds are unchanged, so the ceremony cut still stands alone. Scene and voice start times are recomputed from the
mp3 lengths with the same gap and holds as before. Length 4:07.2.

**Check.** `pakej video bina` check passes; `pakej video akhir` + `ukur` on the rendered file (length = audio length, loudness,
true peak).

**Undo.** Remove the nine lines from `video/skrip.json` and their scenes from `video/index.tmpl`, then rebuild; D45 holds.

## D47. The video thumbnail is rendered from the live home page, not drawn (18 December 2026)

**Context.** YouTube picks a frame from the middle of the video as its thumbnail unless one is uploaded with it, and that frame
is what a judge sees in the form, the gallery and the README link. A middle frame of this video is a dense dashboard with a caption.

**Decision.** `npm run video:thumbnail` opens the hosted home page, lets the hero replay reach the manager's decision and captures
the phone with its decision card (YES stamp), then fills `video/thumbnail.tmpl.html` with that capture, the home page title
(`messages/en.json` `hero.title`), the URL and event from `video/filem.json` and the mark from `app/icon.svg`. The result is
`video/thumbnail.jpg` (1280 x 720, under YouTube's 2 MB limit, enforced by the script) and `video/thumbnail.json`, which records
the source URL, the commit and the time, so a later change to the hero or the copy shows the thumbnail is stale. No text is
written for the thumbnail alone.

**Check.** The script fails when the hero phone is missing or the JPEG is over 2 MB; the image was looked at after each render.

**Undo.** Upload the video without a custom thumbnail; YouTube falls back to its own frame. Delete the script, the template and
the two files.

## D48. The submission is recorded as a timestamped snapshot, rebuilt on each change (18 December 2026)

**Context.** The form answers, the video, the deck and the links change until the last hour, and after the deadline there must be
one record of exactly what was handed in. Copying values by hand into a file drifts from the files themselves.

**Decision.** `npm run submission:snapshot` reads `config/submission.json` and writes `evidence/submission/<UTC stamp>.json`: the
commit, each form answer exactly as pasted with its word count against the form limit, the sha256 and size of the video, thumbnail
and deck (the video's length from `video/filem.json`, at most 300 seconds), and the links from `kit.config.json`. An empty link or a
missing file is listed under `missing` and sets `ready` to false; nothing is guessed. A new snapshot is taken whenever one of
those changes (YouTube link, public repo link, final video); older snapshots stay as history.

**Check.** `tests/submission.test.mjs` runs the script on a temporary folder: word limits, a video over five minutes, missing
links and files, and the ready case.

**Undo.** Delete the script, its config and test, and the snapshot folder.

## D49. A request with the sender's number and no booking code gets that sender's judge stay (18 December 2026)

**Context.** In the live run of 18 December (`evidence/live/20261218-windows.md`) the Kipps agent answered «judge mode» from its
instructions without calling `judge_mode`. No sandbox stay existed, so every `request_action` came back `needs_info` (booking
code) and none of the five planned escalations happened. A judge who messages the number would see the same. The fix cannot rely
on the agent alone: the agent's choice of function is the part Nod does not control.

**Decision.** `request_action` with a `phone` and no `booking_code`, for a request type whose policy needs a booking code, gets the
sender's sandbox stay (D-N13): the stay already linked to that sender while it is still booked, else a new one. The answer carries
`judge_stay` (code, last name, room, `started`), and on a new stay the guest's text starts with `config/lang` `judge.auto_intro`.
`judge_mode` called with `phone` links its stay to the sender the same way. The sender is kept as a salted sha256 in memory only
(D-N11); a restart forgets it and the next request gets a new stay. `config/nod.json judge.by_phone` switches it: `true` for this
demo, where every hotel, stay and guest is fictional and every visitor is a judge; a real hotel sets `false` and keeps
«booking code?». The agent instructions now say that only `judge_mode` starts judge mode, to use `judge_stay.booking_code`, and to
retry a failed function once (rules 9 and «How to fill»); they reach the Kipps dashboard through `kipps/APPLY.md`.

**Check.** `tests/unit/judge-by-phone.test.ts`: a request with the number and no code escalates with the decision link in the
chat (red on the old handler), one stay per sender with the intro once, `judge_mode` with the number links, and a booking code, no
number, a type without a booking, or `by_phone: false` change nothing.

**Undo.** `judge.by_phone: false` in `config/nod.json` and deploy.

## D50. A live run is scored from the guest side's send log, not from the Kipps conversation (18 December 2026)

**Context.** `npm run live:read` matched planned messages against the WhatsApp conversation from
`GET /integrations/whatsapp-conversation-by-number/`. On 18 December that endpoint returned the last 10 of 46 messages
(`has_more_messages: true`; `page`, `page_size`, `search` change nothing, and the API schema has no other conversation read), so
the reader saw 4 of the 20 messages and wrote 3 of 20 correct, while the hand-read table from the send times said 12 of 20
(`evidence/live/20261218-windows.md`).

**Decision.** The guest side keeps a send log (`evidence/live/<YYYYMMDD>-sends.json`: message id and UTC time, no text, no
number) and `live:read --sends <file>` takes each message's window from its send to the next send, reads the calls from
`function_calls`, and uses Kipps only for first reply times. The log is checked before any read (known ids including the voice
note, zoned times, no repeats, rising order) and the result records `source` and the log's file name. With `--sends` and no Kipps
key or guest number, Kipps is not read. Reading back every 4 messages during the run was the other option; it ties the reader to
the run's pace and still loses lines if one read is missed.

**Not done.** The 18 December run kept no send log, so `evidence/live/20261218.json` is not regenerated: its score stays the
hand-read table. The next live run writes the log.

**Amendment (18 December 2026, 21:45 UTC).** The sentence above is wrong: the guest side's plain time log of the 18 December run
holds one `hantar` time for each of lr-01 to lr-20 (counted 17:37 UTC). `npm run live:sends` (`scripts/live-sends.mjs`,
`sendsFromLog` in `src/live/sends.ts`) turns such a log into the send log, so `evidence/live/20261218.json` is to be regenerated
from it with `--sends`; `evidence/live/20261218-windows.md` stays as the cross-check.

**Check.** `tests/unit/live-sends.test.ts`: a 20-message log with a 2-line Kipps tail scores all 20 (the Kipps-only reading sees
1), a call after the next send moves to the next message, the voice note closes a window, and a bad log names every problem.

**Undo.** Run `live:read` without `--sends`.

## D51. A server-side monitor opens a request when the agent missed a guest message (18 December 2026)
**Context.** In the live run of 18 December, 8 of 20 guest messages got no Nod function call. Nod's log shows no failed or
rejected call in that window (13 successful calls, no `desk.function_failed`), so the misses happened before Kipps reached Nod:
four replies were error-style («trouble sending, please try again»), one promised the duty manager and called nothing
(`evidence/live/20261218-windows.md`). PLAN row J20 builds a fallback only when the live rate is under 95 %; it was 60 %.

**Decision.** `src/watch/` reads the WhatsApp conversation list in Kipps every `watch.poll_s` (the same
`/integrations/whatsapp-conversation-by-number/` read the live reader uses; it returns every conversation's last 10 messages).
A guest message is judged once it is `settle_s` old and younger than `max_age_min`; its window runs to the next guest message.
No call to any `acted_fns` function in the window, plus no agent reply, a reply with a `promise_reply` word, or a reply with an
`error_reply` word = a miss. A plain answer with no call is never flagged. Each miss opens one `human_request` through the same
`request_action` path the agent uses (card, ladder, `/board`), on the sender's sandbox stay when judge mode linked one, else with
room `unknown_room`. Matching is lower-case substrings from config: no model, no translation (D-N3, D-N10). A manager's chat is
skipped. Each message is acted on once (`watch_seen`: salted hash of number + time, the reason, the request id; no number, no
text). The monitor's request is not written to `function_calls`, so the live score still measures the agent alone.

**Not done.** `watch.enabled` is `false` in this change: the read is a Kipps call, and live Kipps calls belong to the live-run
rows (J18). It is switched on and deployed before the second live run, which then measures it. Function calls carry no number,
so a call from another chat in the same window counts as acted (fewer false alarms, some misses not caught).

**Check.** `tests/unit/watch.test.ts`: the three miss kinds, a call or a plain answer not flagged, the window ending at the next
guest message, settle and age limits, off = no read, one request per message across passes with no `function_calls` row, the
judge stay used, a manager's chat skipped, a failed read logged.

**Undo.** `watch.enabled: false` (the default here); the table stays empty.

## D52. The missed-message monitor is switched on before the second live run (18 December 2026)

**Context.** D51 built the monitor switched off and left switching it on to the second live run. That run is done by a
helper on the guest side at a time no builder session controls; if the hosted demo still ran with the monitor off, the run
could not measure it.

**Decision.** `watch.enabled` is `true` from 0.2.14 and the hosted demo is deployed with it now. The read is one GET of the
conversation list per minute (`watch.poll_s`, up to `max_pages`); the status reads of the same API cost 0 credits
(`npm run kipps:status`, `credits_spent` 0). A miss sends a manager card only to numbers in `state/managers.json`.

**Check.** `tests/unit/watch.test.ts` (on, off, read failure); after the deploy `/api/health` answers 200 with 0.2.14 and the
event log shows no `watch.tick_failed`.

**Undo.** `watch.enabled: false` and deploy, or `bash deploy/deploy.sh --rollback` (0.2.13).


## D53. The sender's number is taken from where the platform puts it, and where it came from is recorded (18 December 2026)

**Context.** Spike S1 is now measured on the live run of 18 December (`evidence/spikes/S1.json`): 0 of 13 function calls carried
a number in `phone`. The model fills the parameters and, by this result, is not given the sender's number, so judge mode by phone (D49),
`manager_inbox`, `guest_context` and the contact write on `request_action` never had a number to work with. The Kipps docs say
only that a function «uses the phone number of the active WhatsApp session» by default; they do not say whether, or where, that
number reaches an external API. The server of that run kept no record of the request's other keys or headers.

**Decision.** Before a function runs, `src/kipps/session.ts` looks for a phone-shaped value (8 to 15 digits, optional `+`,
spaces, dashes, brackets) in headers, query parameters and body keys (one level deep) whose name matches
`config/nod.json kipps.session_phone.key_pattern`. A value found there wins over the `phone` parameter, because the platform
knows the number and the model can only guess it. Each call records `sender_from` (`param`, `header:<name>`, `query:<name>`,
`body:<path>` or `none`) and `request_keys`: the names, never the values, of the body keys, query parameters and matching headers
(migration 11). `npm run s1:read` counts calls per source (`by_source`).

**Check.** `tests/unit/session-phone.test.ts`: a number only in a header gives a request without a booking code the sender's judge
stay and is recorded as `header:x-user-phone` (red on the old handler, which ignored headers); no number anywhere keeps
`needs_info` and `none`; a manager's number in the query reaches `manager_inbox`; the stored row holds no digits of the number.

**What it does not settle.** If Kipps sends the number nowhere, the second live run will show `none` again, and `request_keys`
will show what Kipps does send. The signed decision link in the chat (D-N2) and `/board` stay the decision path either way.

**Undo.** Set `kipps.session_phone.key_pattern` to a name no request uses (for example `^$`) and deploy: only the `phone`
parameter counts again. The migration only adds two columns.

## D54. The `{{phone_number}}` placeholder comes first; the server-side sender (D53) stays the second path (18 December 2026)

**Context.** Spike S1 measured 0 of 13 function calls with a number in `phone` (D53). The Kipps documentation on dynamic
parameters (docs.kipps.ai, «Voice Agent → Dynamic parameters», read 18 December) says the `{{phone_number}}` placeholder is always
available in an agent's instructions and is replaced with the contact's number. Whether the WhatsApp agent replaces it the same
way is not documented; it is measured by the second live run. The same run showed a Malay guest asked to repeat in English (lr-05,
`evidence/live/20261218-windows.md`).

**Decision.** The pasted instructions in `kipps/agent.md` open with «The guest's WhatsApp number is {{phone_number}}. Pass it as
`phone` in every function call. Never ask the guest for their number.» The `phone` line under «How to fill the functions» names the
placeholder and all seven functions that take `phone`; each `phone` description in `kipps/functions.json` points to it. Rule 1
now answers Malay in Malay and never asks a guest to write in another language. A number found by `src/kipps/session.ts` (D53)
still wins over the parameter, so the two paths do not conflict; `sender_from` shows which one carried it.

**Check.** `tests/kipps.test.mjs` «W1 / D54» (red on the previous `kipps/agent.md` and `kipps/functions.json`): the first pasted
line, the placeholder on every `phone` parameter, every function with `phone` named where it is explained, and the Malay rule.
The live measure is `npm run s1:read` after the second run: `with_phone` ≥ 1 with `sender_from` `param`.

**What it does not settle.** If the WhatsApp agent leaves the placeholder as literal text, the server sees `{{phone_number}}`,
which is not phone-shaped, and behaves as with no number (`needs_info`, D53). Judge mode by booking code stays the fallback.

**Undo.** Remove the first pasted line and the placeholder from the `phone` line and descriptions, and paste the instructions
again. Nothing on the server changes.

## D55. Every authorised function call is recorded with its answer time; read-backs every 4 sends keep reply times (18 December 2026)

**Context.** In the live run of 18 December three messages (lr-13, lr-14, lr-17) got a «trouble sending / processing /
fetching» reply from the agent. The server database of that run holds 13 function calls between 09:11 and 09:42 UTC, all HTTP
200, and none in those three windows; the event log has no failed function (`desk.function_failed`) either. So nothing that
reached a recorded path failed. But the server then recorded only calls to a known function with a JSON body: a call with a wrong
secret, an unknown function name or a body that was not JSON answered 404 or 400 and left no trace, and no answer time was kept
at all. Kipps asks for function answers under 5 seconds. The reader also lost reply times, because Kipps returns only the last
10 messages of a conversation.

**Decision.** (1) `runFunction` records every authorised call, including an unknown name (stored when it looks like a name,
otherwise `?`) and a body that is not a JSON object (`bad_json`), with `ms`, the milliseconds from the runner receiving the call
to its answer (migration 12). (2) A wrong secret or key writes one log line with the function name only (no secret, no body).
(3) `src/live/timing.ts` gives the median, p95 (nearest rank), maximum and the count over `config/live-run.json
function_ms_limit` (5000); `npm run s1:read` and `npm run live:read` print it as `server_ms`. (4) `docs/LIVE-RUN.md` reads the run
back after every 4 sends; `keepReplies` keeps reply times an earlier read of the same run (`since`) found.

**What it settles about lr-13/14/17.** Nothing on Nod's side failed in a way it recorded; whether the agent's requests reached
the server at all in those windows is unknown for run 1. In run 2, the function log answers it: a row with 404 or 400 means a
wrong shape on our side to fix; no row plus a container log line means a wrong URL or key; neither means the agent did not call.

**Check.** `tests/unit/live-run.test.ts`: an unknown name, a name with spaces and a null body are rows with 404 / 400; each row
has a whole `ms` (both red on the old runner). `tests/unit/live-timing.test.ts`: the figures, untimed old rows, and kept reply
times (red: the functions did not exist).

**Undo.** Revert the runner to record known functions only; the migration only adds one column.

## D56. The voice route is measured once; it stays switched off and the route is the workflow webhook (18 December 2026)

**Context.** W8 asked for one real outbound call from the Kipps Voice Agent to the duty manager on the Free plan, without
buying a number: the SIP route first, the workflow webhook once if that answered 4xx. The voice agent "Nod Duty Call" was
created in the dashboard from `kipps/voice-agent.md`; `GET /speech/voicebot/` lists it.

**Measured** (`npm run kipps:voice -- --call`, `evidence/voice/20261218.json`, balance 966.20 credits in the dashboard before
the call, above the 350 floor of `config/budget.json`). `/speech/outbound-sip-call/` answered HTTP 400 "voicebot_id,
end_user_number, and did_number are required". The workflow webhook answered HTTP 400 "phone is required". No phone rang.

**Decision.** (1) `kipps.voice.voicebot_id` is the agent's id. (2) The SIP body uses the keys Kipps named; the route still
cannot ring, because `did_number` is a number bought in Kipps and none is bought (no spend, KJ5). (3) The webhook body carries
`phone` (and keeps `phone_number`); `route` is `flow_webhook`, the only published path whose remaining miss was on our side.
(4) `sla.voice_enabled` stays `false`: the corrected body has not been sent, and W8 allowed one try per route.
(5) `scripts/kipps-voice-call.mjs` refuses a second call on the same day and below the credit floor.

**Check.** `tests/unit/voice.test.ts` "voice routes as Kipps answered them": the shipped bodies carry the keys Kipps asked for
and the shipped route is not `sip_call` (red on the old config). `docs/LIMITS.md` names what was measured.

**Undo.** Set `route` back to `phone_call` and empty `voicebot_id`; nothing else depends on them while the switch is off.

## D57. An approved follow-up template is proven with one send to the duty manager, not by waiting for a guest (18 December 2026)

**Context.** The template reading of 18 December 20:55 UTC (`evidence/templates.json`) shows `nod_csat_en/hi` and
`nod_fix_check_en/hi` APPROVED. The server already schedules both after a request closes (D-N18, D34), so nothing has to be
switched on; what was missing is one real send through Kipps with the body the server uses. No guest of a closed request was
waiting, and messages go only to guests who wrote first and to the managers on the server's list.

**Decision.** `npm run kipps:template-send -- <template>` (`scripts/kipps-template-send.mjs`) sends ONE follow-up template to
the primary manager in the server's manager list with the body of `src/followup/ask.ts` and a fictional request id. It refuses
a template that is not a follow-up template or not APPROVED in the last reading, a second send on the same day, and a send
when the last balance reading is at or below the credit floor of `config/budget.json`. It records the HTTP status and the
answer's field names, never the number or a message id.

**Measured.** `nod_csat_en` → HTTP 200 in 3 992 ms, answer `{ result }` (`evidence/templates/send-20261218.json`, balance
966.20 before). Delivery on the handset is not recorded by the script.

**Check.** `tests/unit/template-send.test.ts`: approved follow-up templates only, once a day, above the floor; the recorded
answer carries no number or message id.

**Undo.** Delete the script and its npm entry; the server path does not use it.

## D58. The site follows the visitor's light or dark setting; one doubled card edge removed (19 December 2026)

**Context.** The site shipped one theme (light). `design/tokens.json` already held a measured dark palette, unused. On the
desktop hero the floating manager card sat in a wrapper with the frame shadow around a card that has its own border: two
edges on one card, counted as a card inside a card by the look check of 16 December (J13).

**Decision.** `kit.config.json` `followSystem: true`; `scripts/tokens.mjs` emits the light theme in `:root` and the dark one
under `@media (prefers-color-scheme: dark)`, with the contrast floors checked for both (dark: text 18.4:1, muted 8.7:1, text
on accent 5.2:1). Two roles change meaning in dark: `frame` (drawn phones) becomes a lifted charcoal, and a new `ink` /
`ink-foreground` pair carries the notice strip and the night section, which would otherwise turn into white slabs. Toasts
follow the system too. The hero card keeps its border and loses the wrapper shadow. Light renders are unchanged otherwise.

**Check.** `tests/static.test.mjs`: the dark block exists only with `followSystem`, carries the dark page colour, and never
maps `frame` or `ink` onto the text colour (red on the old generator). Rendered at iPhone 13 (WebKit), 320 px and 1440 px
(Chromium) in both schemes on `/`, `/board`, `/stage`, `/settings`: no horizontal overflow, no card inside a card.

**Undo.** `followSystem: false` and `npm run tokens`: the CSS is the light theme alone again.

## D59. The demo watch runs five days past the results, not up to them (19 December 2026)

Overrides: PRD M2 (hourly check «until Wednesday 23 December»), for the end date only.

**Context.** D29 stopped the hourly health check at 23:59 IST on 23 December, the day the organisers announce the results.
A judge who opens the demo on the evening of the announcement, or a day later, would hit a site nobody watches. The
pre-submission check flags any expiry in tracked config that ends before the judging can be over.

**Decision.** `config/monitor.json` gains `results_on` (23 December, the organisers' date) and `watch_days_after_results`
(5); `watch_until` moves to 29 December 00:00 IST, one day before the purge. The purge date (`purge_at`, PRD §5.11) and the
`TAMAT:2026-12-31` end of the cron line stay as they are, so the generic two-week floor of that check (3 January) is not
met on purpose: keeping guest text longer is a privacy cost, an unwatched site after the results is not. The running cron
line reads the file on each run, so no deploy is needed.

**Check.** `tests/monitor.test.mjs`: `watch_until` is at least `watch_days_after_results` days after `results_on` (red on the
old file), still before `purge_at`, and the existing phase tests pass with the new dates.

**Undo.** Set `watch_until` back to `2026-12-23T23:59:00+05:30`.

## D60. The demo video is refreshed from the hosted 0.2.19 before the second WhatsApp run (19 December 2026)

**Context.** The 4:07 cut (D46) was rendered on 18 December before the agent first answered on WhatsApp, before Meta approved
four templates and before the 0.2.18 and 0.2.19 screens. The plan wants the final video built around a real WhatsApp chat from
the second live run, which has not happened yet, and keeps a cut-off of 21:00 MYT on 19 December for a fallback cut.

**Decision.** Rebuild the fallback now so the cut-off has an up-to-date film to fall back on: every product screen is shot
again from the hosted 0.2.19 (`scripts/video-shots.mjs`), the limits line states the first live run as measured (12 of 20 right
calls, none of 5 escalations reached a manager; `evidence/live/20261218-windows.md`), and one new line with a card shows the four
templates Meta approved out of eight and the one test send (`evidence/templates.json`, `evidence/templates/send-20261218.json`).
Only those two lines are voiced again; the other 24 keep their audio. The real WhatsApp chat, the YouTube upload and the `v1.0.0`
tag stay with the rest of the video row; when the second run's recording exists, its scenes replace `buka` and `nod` as
`docs/submission/VIDEO-SCRIPT.md` describes.

**Check.** `pakej video bina --semak-sahaja` passes; the rendered file is measured by `pakej video akhir` and `ukur`
(length ≤ 300 s, −16 LUFS, peak, picture and sound lengths) into `video/JANA.json`.

**Undo.** `git revert` of this change restores the 4:07 script and timings; the 4:07 mp4 was not uploaded anywhere.

## D61. The monitor closes the three gaps of the first WhatsApp run, and the agent rules forbid asking leave (19 December 2026)

**Context.** The live run of 18 December scored 12 of 20 right calls and none of 5 escalations reached a manager
(`evidence/live/20261218.json`). Three gaps were left after D49–D53: the agent asked «would you like me to request…» instead of
calling (lr-06), which the monitor did not flag because it is an ordinary reply; «judge mode» was answered from the instructions
with no `judge_mode` call; and with no sender number every request stopped at `needs_info` «booking code?». Whether Kipps passes
the sender's number at all is not measured yet (`function_calls` has no `sender_from` other than `none` since the run). The
monitor is the only part of Nod that sees each chat's number, through the Kipps conversation list.

**Decision.** Two layers. (1) Agent rules 5 and 9 (`kipps/agent.md`): call `request_action` as soon as the guest asks, never ask
whether to send it, never mention the manager without `sent_to_manager`; «judge mode» = `judge_mode` as the first and only
action. (2) The monitor (`src/watch/`, words and switches in `config/nod.json` `watch`): a reply with an `offer_reply` phrase
and no call is a miss (`offer_reply`); with `judge.by_phone`, a guest line with a `judge_text` phrase and no `judge_mode` call
that carried a number links a sandbox stay to that chat (the stay `judge_mode` made when its code is in the call log, else a new
one; event `watch.judge_linked`, nothing is sent); and with `judge.by_phone` and `stuck_needs_info`, a window whose only calls are
`request_action` → `needs_info` with no number, in a chat that has a judge stay, opens a `human_request` on that stay
(`needs_info_no_number`). A chat with no judge stay is left alone: a real guest does need a booking code. Matching is still by
time; two judge chats in the same window can be swapped (`docs/LIMITS.md`). Word matching stays lower-case substrings from
config, no model and no translation (D-N3, D-N10). The agent's score (`function_calls`) does not change; the monitor's
escalations are its own rows in `watch_seen`.

**Check.** `tests/unit/watch-judge.test.ts` (8 of its 10 tests fail on the D52 monitor) and `tests/unit/watch.test.ts`.

**Undo.** `config/nod.json` `watch.offer_reply: []` and `watch.stuck_needs_info: false` (or `judge.by_phone: false`, which also
stops the links), then deploy; or `bash deploy/deploy.sh --rollback` to 0.2.19. The agent rules go back by choosing the Kipps
version of 18 December, 05:34:31 PM in the Versions menu.

## D62. The live-run reader counts the monitor's escalations beside the agent's (19 December 2026)

**Context.** Since D51 and D61 a request can reach the duty manager two ways in a live run: the agent calls `request_action`, or
the server-side monitor opens one for a message the agent missed (`watch_seen`, one row per judged guest message with its `why`
and the request id). `live:read` counted only the first, so a run where the monitor carried the requests would still read
«0 of 5 escalations».

**Decision.** `live:read` (`src/live/monitor.ts`) reads `watch_seen` rows whose message time is in the run (`--since`, and
`--until` when given) and adds to `escalations`: `monitor` (rows with a request id; a row whose request could not be opened is not
counted), `monitor_by_why` (the same rows by `why`) and `reached_manager` = `live` + `monitor`. `functions_correct`, `rate` and
`live` stay the agent's own score. A database from before the monitor (no `watch_seen` table) gives `monitor` 0.
`evidence/live/20261218.json` was regenerated with the same arguments: only the three new fields appear (monitor 0, reached 0).

**Check.** `tests/unit/live-monitor.test.ts` (fails when monitor rows are added to `functions_correct`).

**Undo.** Remove the `withMonitor` call in `scripts/live-run-read.mjs`; the agent score is unchanged either way.

**Amendment.** The count (`withMonitor`, `MonitorRow`) lives in `src/live/score.ts`, next to the agent score it is reported
beside, as the L3 plan row names; `src/live/monitor.ts` only reads the `watch_seen` rows. Output is unchanged (the 18 Dec run reads monitor 0 again).

## D63. One escalation of the live run is timed step by step from the server's own records (19 December 2026)

**Context.** The plan's W3e asks for one full escalation on real WhatsApp with the time of each step in
`evidence/live/<date>-escalation.json`. `live:read` scores the 20 messages but never follows a request past «sent to the duty
manager», and Kipps keeps only the last 10 chat lines, so the times cannot come from the chat.

**Decision.** `npm run live:escalation` (`src/live/escalation.ts`) reads a copy of the database only: the request (the first opened
since `--since`, or `--id`), its event rows by `ref`, and `function_calls`. Each step in `config/live-run.json` `escalation.steps`
is the first matching row after the request opened (less `window_slack_s`) and after the step it names in `after`; the guest's
answer is the first `check_status` or `guest_context` for the stay after the decision, because a judge chat gets the answer when
the guest writes again. `complete` and `missing` name the required steps; no text, number or link is kept. The live-run page step 4
now asks for one follow-up line after approving lr-06; it falls inside lr-06's window, where the score only asks whether the
expected function was among the calls.

**Check.** `tests/unit/live-escalation.test.ts` runs the real path (request_action, decision by link, check_status) and reads it back.

**Undo.** Remove the script, the module and the `escalation` block; `live:read` does not use them.

## D64. The second live run is published as measured, short of the target (19 December 2026)

**Context.** The plan's W3b reads back the second live WhatsApp run (19 December, 03:15-04:15 UTC) and sets a target of 17 of 20
right calls and at least 4 escalations reaching the manager; below that, the real numbers are published, not softened (KJ7).

**Decision.** `evidence/live/20261219.json` is generated by `live:read` from the guest side's send times
(`evidence/live/20261219-sends.json`, ids and times only) and a read-only copy of the server database: 18 of 20 right calls, 3 of
5 planned escalations reached the manager plus 1 unplanned (`meets_target: false`), server answers median 12 ms. Spike S1 passes:
17 of 21 calls carried the sender's number, all from the `phone` parameter filled by `{{phone_number}}` (D54); D53's header path
stays as the second route. The server's own event counts for the run (contact saves, template rejections) are kept in
`evidence/live/20261219-events.json`, counts only. No reply text or time was kept because the read-back was not run during the
sends, and the one full escalation (W3e) was not completed (no approval in the run).

**Check.** `npm run live:read`, `s1:read` and `live:escalation` with the commands in `docs/LIVE-RUN.md`; the JSON files name their
`since` and source.

**Undo.** Delete the four `20261219` files and restore `evidence/spikes/S1.json` from git; the first run's files are unchanged.

## D65. The second live run's reply times are read from Kipps' last 10 lines (19 December 2026)

Supersedes: D64's sentence «no reply text or time was kept».

**Context.** D64 generated `evidence/live/20261219.json` without the guest's number, so Kipps was not read and every first reply
time was empty. Kipps returns only the last 10 lines of a chat, and the next planned guest line (the W3e follow-up) would push
this run's lines out.

**Decision.** `live:read` was run again at 04:57 UTC with the same `since`, send log and credit readings, this time with the
guest's number (from the host's state, never written) and the salt: the conversation was found and truncated, and the last five
messages (lr-16 to lr-20) got first reply times, median 13.5 s from the send-log time to the agent's first line. The other 15
rows stay empty; they are not filled from the guest side's polling log, which waited in 10-second steps and stopped seeing new
lines after lr-08. Call counts, escalations and credits are unchanged (18 of 20, 3 + 1 of 5, 35.1). The same read showed every one
of the five replies in the guest's language; lr-20 (Hindi in Latin letters) was answered in Devanagari. That is noted for the
Indian-language row, not stored, because the reader keeps no text. `docs/LIMITS.md` now says the run's guest and duty manager were
the same phone.

**Check.** `evidence/live/20261219.json` `guest` is a salted hash, `reads` one GET 200, `median_first_reply_s` 13.5.

**Undo.** Restore `evidence/live/20261219.json` from D64's commit; nothing else reads the reply times.

## D66. Public text follows the second live run (19 December 2026)

**Context.** README, the form draft, slide 6, the talk script and the home page still gave the first run (12 of 20 right
calls, 0 of 5 escalations, rerun pending). The second run is measured (D64, D65).

**Decision.** Every public line that quoted run 1 now quotes run 2 from `evidence/live/20261219.json`: 18 of 20 right calls,
3 of the 5 requests that needed a manager reached one. The form's last paragraph is the version with these numbers (430 words,
limit 450). The README limits table says what is still short (2 escalations missed, 1 sent up that did not need to, no manager
decision from a phone) and that Contacts were saved 24 times from a real chat (`evidence/live/20261219-events.json`), where it
used to say not yet. The home page also says nine functions (`evidence/templates.json` `functions_present`), not five. The
median reply time (13.5 s) stays in `evidence/` and D65 only: it covers 5 of 20 replies and the README is at its word limit.

**Check.** No README, form, deck, talk or home page line says «rerun pending» or «12 of 20» as the current run;
`npm run submission:snapshot` within limits; `gilap readme` passes.

**Undo.** Revert this commit and run `pakej dek` again.

## D67. The video opens on the real WhatsApp chat of the second live run (19 December 2026)

**Context.** The cut from D60 opens on the stage replay and its limits line quotes the first run (12 of 20, none of 5
escalations). The second run (D64) left WhatsApp Web captures of the real chat, but each capture also shows the tester's own
chat list, other contacts and the bot number in the chat header.

**Decision.** The opening (`buka`, `nod`) and limits (`jujur`) scenes show crops of the chat pane only (`video/chat.json`,
`scripts/video-chat-crop.py`): Hindi, Hinglish and Malay messages answered in the same language, a late checkout settled, a
request sent up to the duty manager, one Hindi request that got an error reply, and the last messages. The captures stay out of
git. The manager card is still shown on the demo site and the narration says so: no manager decision was made from a phone in
the run. The limits line quotes run 2 (18 of 20, 3 of the 5 planned escalations). Only these three lines are voiced again; every product screen is shot again from the hosted 0.2.21, so the limits table on
screen matches the narration. The opening now runs 28 s before the name card, so the stand-alone opening is 38 s, not 30 s. The reply time is not narrated (5 of
20 timed).

**Check.** No crop shows a phone number, a chat list or a name other than the hotel's; `pakej video bina --semak-sahaja` passes;
`pakej video akhir` and `ukur` pass on the new render; length stays under 5:00.

**Undo.** Revert this commit; `video/index.tmpl`, `skrip.json` and `filem.json` go back to the D60 cut and the three old lines
are voiced again by `pakej video suara`.

## D68. Video badges say which frames are the real chat (19 December 2026)

**Context.** In the D67 cut the badge "Real WhatsApp chat from a test run" stayed up for the first 27.7 s and also sat on the
name card. From 18.4 s the screen is the demo site (a sample room-change card and its guest view), not the chat, so the badge
called a staged replay real. The narration there is about the late checkout sent up in the chat; the site has no such card.
The limits scene showed two more chat crops with no badge, and the top-right badge covered the site's EN/BM toggle.

**Decision.** The real-chat badge (`filem.json teks.ulang`) runs only while a chat crop is the top frame: 0 to 18.43 s and
239.15 to 248.8 s. The two demo-site shots get their own badge, centred under the site header: "Demo site replay with a sample
request (a room change). Fictional hotel and guests." (`teks.pentas`). The name card says only that the hotel, guests and
bookings are fictional (`teks.fiksyen`). Narration and timing are unchanged, so no line is voiced again.
`tests/video-chat.test.mjs` reads the template and fails when a real-chat badge outlasts the chat frames or a chat stretch has
no badge.

**Undo.** Revert this commit; the D67 badge comes back.

## D69. Version 1.0.0: the published video is linked everywhere a judge starts (19 December 2026)

**Context.** The demo video (`video/demo.mp4`, 272.6 s, sha256 `ef02b050…`) is now an unlisted YouTube video. The README
header, the home page and the form draft still said the video was to come.

**Decision.** `kit.config.json video` holds the YouTube address, so the existing judge step and notice-bar link on the site
appear (no new UI). The README header line starts with "▶︎ Demo video, 4 min 33 s", with the video thumbnail
(`video/thumbnail.jpg`) under the opening sentence; the form draft's video field holds the address. To stay inside the
README word budget, two sentences in "The problem" and one under "What Nod does" are shorter and the architecture alt text
is trimmed. This is release 1.0.0 (tag `v1.0.0`), deployed to the hosted demo.

**Check.** `gilap readme` passes; the house header check (video link with a length, PDF link in the first 25 lines) passes;
`semak_hantar` video checks pass (length, loudness, peak, engine hash).

**Undo.** Set `kit.config.json video` back to ""; the site hides both links again. Deploy rollback: `bash deploy/deploy.sh --rollback`.

## D70. Subtitles file next to the demo video (19 December 2026)

**Context.** The demo video has burned-in English captions, but no subtitle track or `.srt` file. Players, YouTube's
caption upload and screen readers cannot use captions that are only pixels, and the submission check warns about it.

**Decision.** `npm run video:srt` writes `video/demo.srt` from the caption clips of the rendered composition
(`video/index.html`): the same 133 cues, words and seconds as the picture, so the file cannot drift from the video that
was published. The logic is `src/video/captions.ts` (read-only parse + SubRip writer); the script refuses a cue that ends
after the video. The `.srt` is tracked; the mp4 stays out of git. Uploading it to the YouTube video is a channel-owner step,
not part of this change.

**Check.** `tests/unit/video-captions.test.ts` (order, entity decoding, skipped clips, SubRip timestamps); the generated
file has 133 cues inside the 272.55 s composition.

**Undo.** Delete `video/demo.srt`, the script, the module and the npm entry; the video itself is unchanged.

## D71. The approved manager card is proven with one send to the duty manager (19 December 2026)

**Context.** The template reading of 19 December 11:33 UTC (`evidence/templates.json`) shows all eight submitted templates
APPROVED, the short manager card, the card with quick replies and the guest notice included. The server already sends
`card.template` (`nod_manager_card_short_en`) when `request_action` escalates and the guest notice on the ladder's
`update_guest` step, so nothing has to be switched on in config. What was missing is one real card send through Kipps with
the server's body. The quick-reply card stays unused: a tapped «Approve» reaches the agent as plain text with no request
attached, while the link in the short card is signed for one request and one manager.

**Decision.** Extends D57. `npm run kipps:template-send -- <template>` may also send `card.template`, filled with the short
card's slots from `card.sample` (its link opens the sample decision page), once per template per day, to the primary
manager in the server's list. The day's evidence file keeps every send. One card was sent: HTTP 200
(`evidence/templates/send-20261219.json`). Texts that said the card was in Meta's review now say what was measured: approved,
one card accepted by Kipps, none pushed by a live request yet.

**Check.** `tests/unit/template-send.test.ts` (the card is sendable only when approved, once a day, with the short card's
slots; red on the previous script).

**Undo.** Revert the script change; the evidence files stay (they record what happened).

## D72. Hindi and Hinglish replies of the second live run are labelled from its screen captures (19 December 2026)

**Context.** The plan asks whether the agent answers Hindi and Hinglish guests in their language on real WhatsApp. The
read-back of the second run (`evidence/live/20261219.json`) keeps no reply text, and Kipps returns only the last 10 lines of a
chat, so the replies cannot be read again from the API. The run's WhatsApp Web screen captures (one per message, kept outside
git because they show the tester's chat list) do show every reply. The planned Hindi voice note was not sent: no clip was
made or sent in run 2. The host has a text-to-speech service, but its key is outside this project and the sandboxed build
session cannot read it; WhatsApp Web records only from a microphone, and the owner's voice is not used.

**Decision.** `evidence/live/20261219-languages.json` keeps one label row per Hindi and Hinglish message (reply language,
script, kind), read by eye from the captures, with totals counted from the rows; no reply text. Result: 10 of 10 answered in
Hindi; Hindi 5 of 5 in Devanagari; Hinglish 3 Latin, 1 mixed, 1 Devanagari. The voice note is recorded as not sent, and
`docs/LIMITS.md` says its understanding is untested. The LIMITS line that said no «trouble» reply was known in run 2 now names
lr-15's error line, seen in the captures.

**Check.** `tests/unit/live-languages.test.ts` (rows match the plan and the run read-back, labels from closed sets, totals
counted from rows, the unsent voice note stated in LIMITS).

**Undo.** Delete the evidence file and its test, and revert the LIMITS section.

## D73. The Hindi voice note is a stock text-to-speech clip kept in the repo (19 December 2026)

**Context.** D72 recorded the voice note as not sent because the build session could not reach the host's text-to-speech key.
That key is now readable, and the plan (KJ21) asks for one Hindi clip in a neutral voice, not the owner's and not a copy of anyone's voice.

**Decision.** `demo/voice-note/vn-01.ogg` (Opus, 2.5 s) says `config/live-run.json` `voice_note.text` in a premade stock voice.
`evidence/live/voice-note-clip.json` records its hash, voice, model and a speech-to-text round trip (same words; «4» came back
as «04:00»). It is sent once as an audio attachment from the tester's WhatsApp chat, then read back with
`npm run live:read -- --voice-note --voice-source tts`. Until then `sent` stays false and LIMITS says not sent.
Menindih: the «not readable» reason in D72 (its result rows stand).

**Check.** `tests/unit/live-languages.test.ts` "the voice clip matches its record" (hash of the committed file).

**Undo.** Delete the clip and its record; LIMITS falls back to D72's wording.

## D74. The agent may only trust results from the same turn and may not write web addresses of its own (19 December 2026)

**Context.** The one full escalation on WhatsApp (plan row W3e) was tried in the same chat as the second live run. The agent
answered the late-checkout ask and the manager's «cards» from what the chat already showed: it said the manager had been asked
and listed three decision links that do not exist, with no function call (`evidence/live/20261219-w3e-attempt.json`, server
log: 0 calls, 0 events, 0 requests in the window). Rule 2 already said function results are the only source of truth; a long
chat full of earlier answers outweighed it.

**Decision.** Rule 2 of `kipps/agent.md` adds two sentences: only a result returned in this turn counts (call the function
again even if the chat shows a similar answer), and no web address unless it came from a function result in this turn. The rule
count stays twelve. The retry pastes the new instructions and, where the Kipps inbox lets the old conversation be closed,
starts a new one, so earlier replies are not in the model's context. LIMITS states the failed attempt now; it changes only when a retry is read back.

**Check.** `tests/kipps.test.mjs` "W3e retry / D74" (fails on the old rule 2).

**Undo.** Revert rule 2 and its test; the evidence file and the LIMITS lines stay (they describe what happened).

## D75. «cards» must call manager_inbox first, like «judge mode» (19 December 2026)

**Context.** The second try at the full escalation on WhatsApp (plan row W3e) ran with D74's rule 2 saved on the agent. The
guest's late-checkout ask called `request_action` and the request went to the duty manager at once; the server log holds that
one call. The manager's «cards» was answered with three lines written from earlier messages of the chat, no link and no
`manager_inbox` call, so there was nothing to approve; on the judge-mode fast clock the request ran out to its default outcome
(`evidence/live/20261219-w3e2-attempt.json`, `evidence/live/20261219-escalation-w3e2.json`). Marking the chat resolved in the
Kipps inbox did not start a new conversation. Rule 9 («judge mode» → first and only action) has been followed in both runs.

**Decision.** Rule 11 of `kipps/agent.md` uses rule 9's form: for «cards» the first and only action is `manager_inbox`, before
any other answer, even when the chat already shows requests; the agent never lists requests or writes decision links itself.
The rule count stays twelve. LIMITS says two attempts, not complete; LIVE-RUN step 4 notes the inbox and the fast-clock expiry.

**Check.** `tests/kipps.test.mjs` "W3e retry 2 / D75" (fails on the old rule 11).

**Undo.** Revert rule 11 and its test; the evidence files and LIMITS lines stay (they describe what happened).

## D76. Functions Kipps never delivers are re-entered from the one it does (19 December 2026)

**Context.** The third try at the full escalation on WhatsApp (plan row W3e) ran with D75's rule 11 saved. The agent followed it:
«cards» called `manager_inbox`, and the Kipps inbox marked that call failed. The server has no row for it and no refused-call
log line, so it never reached our route (a wrong path secret still reaches it and is logged, D55). The same path answered 200
from outside through the public address after the try (`evidence/live/20261219-route-probe.json`). Counting the server's
`function_calls` up to the end of the try, Kipps has delivered five of the nine functions and never `check_status`,
`record_fix_check`, `manager_inbox` or `guest_context` (`evidence/live/20261219-function-reach.json`). The Kipps API returns the
function names and parameters but not the saved URLs, so the saved URL cannot be compared from here.

**Decision.** A read-only reader, `npm run live:reach` (`src/live/reach.ts`), lists every ungated function with its recorded
calls before a cut-off. `kipps/APPLY.md` step 5 gains one sub-step: a function added later takes `request_action`'s whole URL,
copied from the dashboard, with only the last part changed; functions that `live:reach` lists as never reached are re-entered the
same way. The fourth try is a stand-in dashboard session: re-enter the four URLs, then repeat the short run. No server change:
the route is shown working, and moving the inbox onto another function would change what the agent is told for no measured gain.

**Check.** `tests/unit/live-reach.test.ts`.

**Undo.** Remove the reader, its npm script and the APPLY sub-step; the evidence files and LIMITS lines stay.

## D77. The manager's inbox moves to a new function name, manager_cards (19 December 2026)

Menindih: D76 (its «No server change» sentence).

**Context.** The fourth try (plan row W3e) ran after the stand-in checked the four never-delivered functions against
`request_action`'s URL: all four already matched and were saved again. `judge_mode` and `request_action` arrived and the
request reached the duty manager; «cards» called `manager_inbox`, which the Kipps inbox marked failed («Could not reach the
external service right now») while the server got no row and no log line (`evidence/live/20261219-w3e4-attempt.json`). The
same URL, re-entered, fails again, and the Kipps API key cannot read the saved URLs (the action detail answers 401). The
functions Kipps does deliver all take `phone` as optional; `manager_inbox` and `guest_context` require it. Next.js answers a
method the route does not export with 405 and no log, so a function stored with another method would also look like a call
that never arrived.

**Decision.** The same inbox answer is served under a second name, `manager_cards`, entered fresh in the dashboard with
`phone` optional (the server already answers `no_phone` when it is missing). Rule 11 and the phone list of `kipps/agent.md`
name `manager_cards`; `manager_inbox` stays served for an older dashboard copy but the agent is no longer pointed at it. The
function route answers any method other than POST with 405 and one log line (method and function name only). The fifth try
is a stand-in dashboard session: add `manager_cards`, paste the instructions, repeat the four-message run.

**Check.** `tests/kipps.test.mjs` (rule 11 names `manager_cards`, no `manager_inbox` in the instructions),
`tests/unit/kipps-route.test.ts` (405 with a log line; `manager_cards` answers like `manager_inbox`).

**Undo.** Point rule 11 back at `manager_inbox`, drop the alias, its `kipps/functions.json` entry and the other-method
handlers; the evidence files and LIMITS lines stay.

## D78. In judge mode the request's reply carries the decision link (19 December 2026)

**Context.** The fifth try at the full escalation on WhatsApp (plan row W3e) ran with `manager_cards` added fresh in the
dashboard. No call of any function reached the server during the try: Kipps marked `request_action` failed («Could not reach
the external service right now») although the same stored URL had reached the server at 15:03 UTC, an hour earlier, and the
route answered from outside right after (`evidence/live/20261219-w3e5-attempt.json`). Across tries 3 to 5 the second call
that fetches the link (`manager_inbox`, then `manager_cards`) never reached the server, while `request_action` has arrived in
every run but this one. The server already returned `decision_link` to the judge's chat in judge mode, and the card ladder skips
the judge's chat on the ground that «the judge already has the link in the chat», but the agent's reply never contained it: the
link was a separate field that rule 5 did not mention.

**Decision.** In judge mode the `reply` of `request_action` ends with one line from the guest's language file
(`judge.decide_here`, four languages) holding the decision link. Rule 5 of `kipps/agent.md` tells the agent to send that last
line unchanged; rule 2 already allows a web address that comes from this turn's function result. The escalation then needs one
delivered call instead of two. «cards» and `manager_cards` stay for a manager outside judge mode. The rule count stays twelve.
The sixth try is a stand-in session: paste the instructions, then lr-01, lr-06, open the link from the reply, approve, ask about
the request.

**Check.** `tests/unit/kipps-functions.test.ts` (the judge's reply ends with the filled `decide_here` line) and
`tests/kipps.test.mjs` "W3e retry 6 / D78" (rule 5); both fail on the old code.

**Undo.** Drop the line from the reply, `judge.decide_here` from the four language files and the schema, and the rule 5
clause; the evidence file and LIMITS lines stay.

## D79. A refused function call names the part that failed (19 December 2026)

**Context.** In the sixth try (`docs/LIMITS.md`, D78) two calls the agent made never showed in the server log, and the only
line a refusal left was «wrong secret or key»: an old URL, a missing `X-Nod-Key` header and a stranger knocking all looked the
same.

**Decision.** `refusal()` in `src/kipps/auth.ts` returns which part failed (`path_secret`, `x_nod_key_missing`,
`x_nod_key_wrong`, `no_secret_set`); `authorized()` is now `refusal() === null`, same rules as before. The route writes one line
from `src/kipps/refused-log.ts`: the reason, the function name, the user agent cut to 60 characters with every configured secret
removed and phone-shaped runs masked, and the names of the body's top-level keys (as in D55 `request_keys`). Never a secret
value, never a body value. The answer stays 404.

**Check.** `tests/unit/kipps-refused.test.ts` (three refusals, a passing call, and no secret, value or number in the line);
it fails on the old code, which has no `refusal` export.

**Undo.** Put back the single «wrong secret or key» line in the route; `authorized()` keeps working either way.

## D80. The decision goes back to the guest through request_action and answer_lookup (19 December 2026)

**Context.** Kipps sends a WhatsApp message only when the guest writes, and in the live runs `check_status`, `manager_inbox`
and `manager_cards` never reached the server, while `request_action` and `answer_lookup` did (`evidence/live/`, D76–D78). The
step `guest_answered` of `config/live-run.json` counted any `check_status` or `guest_context` after the decision, even one that
did not carry it.

**Decision.** `src/kipps/functions/answered.ts`: when a booking's newest request is decided, executed, closed or expired and the
guest has not been told in the chat, the next `request_action` or `answer_lookup` for that booking (code passed, or the
sender's judge stay) carries the decision in `reply`, from the guest's language file (`statusReply`, four languages), and names
it in `answered_request`. The same request type again is the guest asking how it went: the answer is the decision alone
(`result` and `status` `answered`), no second request opens. Any other request gets the decision in front of its own reply.
The event `guest.answered` marks the request, so this happens once. `check_status` names `answered_request` for a decided
request as before it answered. Migration 13 adds `function_calls.answered` (plain `ADD COLUMN`); the reader's step option
`same_request` counts a call only when it names the same request, and `guest_answered` now lists `request_action`,
`answer_lookup` and `check_status` (not `guest_context`, which never carries a decision). Rule 5 of `kipps/agent.md`: a
status question goes to `request_action` with the same booking code and type, and a result with `answered_request` is told
first. No function is added in Kipps; `answer_lookup` takes `booking_code` and `phone` when the agent passes them, but the
Kipps parameter list is unchanged, so on the live agent the decision rides on `request_action`.

**Check.** `tests/unit/answered.test.ts`, `tests/unit/live-escalation.test.ts` "X2a" and `tests/kipps.test.mjs` "X2a / D80";
all fail on the old code.

**Undo.** Drop the three call sites of `answered.ts`, the `same_request` key and the rule 5 sentence; the column stays
(empty).

## D81. A request for a person is handed over without a reason; three live misses get named agent rules (19 December 2026)

**Context.** `human_request` required a `reason`, so «Manager se baat karao please» without one came back `needs_info` and the
agent asked the guest why before handing over. Without a booking code the card also held the handover to ask for a room. In
the second live run (`evidence/live/20261219.json`) three messages missed: lr-07 (Hindi refund of the last night) called
`request_action` but got a question back (`evidence/live/20261219-languages.json` reply kind `question`), lr-08 (Malay waiver of
500) called `lookup_booking` twice and never `request_action`, lr-15 (Hindi «can I stay until 6 pm?») made no call and got the
agent's error line.

**Decision.** `config/escalation.json`: `human_request.required` is `[]` and its new key `fill_from_text: ["reason"]` takes the
reason from the guest's words (else the agent's `ask_en`) when the agent leaves it empty; a reason the agent passes is kept.
The loader refuses a type with no required fields unless it hands the guest to a person at once (`assign_human_now`). The card
of such a type says `card.unknown_room` («not given yet», `config/nod.json`) when no room is known, so it is sent, not held.
New offline scenario `esc-human-noreason-hinglish`: 47 scenarios, 17 must escalate, all pass
(`evidence/suite/offline-202612191819.json`); README, form draft, judge guide, talk script, deck source and home page point to
it. `kipps/agent.md`, one named rule per miss (no model on the server, D-N3): lr-07, a refund of nights is filled from the
room's night price in the knowledge base and `reason` from the guest's words, not asked; lr-08, `lookup_booking` at most twice,
then `request_action` with the code it has; lr-15, a question that asks for something is a request (rule 5). Rule 7: a guest
asking for a person is handed over at once, never asked why or for a booking code first. These rules reach the live agent
only when the instructions are pasted again (X1b / wakil step); the four repeat messages are X3b. The rendered deck and the
video still show 46 until X8 / X4 regenerate them.

**Check.** `tests/unit/human-request.test.ts` (two of four fail on the old code), `tests/scenarios/suite.test.ts`,
`tests/unit/config.test.ts`, `tests/unit/policy-gates.test.ts`.

**Undo.** `human_request.required` back to `["reason"]` and drop `fill_from_text`; `card.unknown_room` is then unused.

## D82. `/try` answers the guest in the language they wrote in; the agent keeps the guest's script (19 December 2026)

**Context.** On `/try` the message «AC kharab hai, room badal do» got its approve or decline answer in English, and only
Hinglish and Malay messages existed; in the second live run 2 of 5 Hinglish messages got a reply in another script
(`docs/LIMITS.md`).

**Decision.** The manager scenario in `data/demo.json` answers in Hinglish (Latin letters) and carries `variants`: Hindi
(Devanagari), Tamil and Malay, each with its own message, acknowledgement and answers, worded like `config/lang/<code>.json`.
`/try` shows a «The guest writes in» picker (the kit's `Segmented`, each name in its own language and `lang`) when the chosen
message has variants; the message, the chat bubbles and the answer follow it and carry the guest's `lang`, never `en` by
default. The manager card stays English (it is an English template). `kipps/agent.md` rule 1 gets three short examples of
keeping the guest's script, and the `message_hint` line says a Hinglish guest gets the hint in Latin letters. Tamil notices
stay drafts (the Kipps template form offers English and Hindi only, KJ11): one line in `docs/LIMITS.md`. The event strip
above the header is one size smaller on phones, so «Send a guest message» is again on the first iPhone 13 screen (it had
wrapped to three lines since the demo video link was added).

**Check.** `tests/machine.test.mjs` (every guest line in its language's script; Hinglish and Malay carry words English does
not; fails on the old data), `tests/e2e/judge-path.spec.ts` (one approve run per language on WebKit iPhone 13 and Chromium).

**Undo.** Drop `variants` and the picker; the other scenarios are untouched. The rule-1 examples reach the live agent only
when the instructions are pasted again (X1b).

## D83. The hero frame is full on first paint (19 December 2026)

**Context.** On a laptop the phone on `/` painted empty: the server HTML drew every chat bubble and the manager card at
opacity 0 (their entrance animation), and the run started from its first step 700 ms after load, so a judge saw one bubble
in a mostly empty phone. Measured on the live site before the change: 0 bubbles and no card in the server HTML, 1 bubble
150 ms after load (desktop 1440).

**Decision.** The hero run starts waiting on the step `demo.hero.firstPaint` (`data/demo.json`, now `decided`): the guest's
message, the agent's answer and the manager's card are in the server HTML at full opacity. Bubbles and the card sit inside
`AnimatePresence initial={false}`, so what is there when the screen mounts is drawn in place and only what arrives later
(the stamp, the guest's answer, everything on "Play again") moves. Autoplay continues from that step instead of restarting;
"Play again" still plays from the start. Reduced motion still jumps to the end state. No filter or backdrop-filter moves.

**Check.** `tests/unit/hero-first-paint.test.ts` (the first-paint step is past the card being sent; play continues, replay
restarts), `tests/e2e/judge-path.spec.ts` «first paint, before any script runs» (JavaScript off: two guest bubbles and the
card at full opacity on Chromium 1440, the guest's words and the card on WebKit iPhone 13). After the change, on a local
build: 2 bubbles + card in the server HTML on desktop.

**Undo.** Remove `firstPaint` from `data/demo.json` (the run then starts unstarted, as before) or set it to an earlier step.

## D84. The demo is watched through 4 January; the judge-text purge keeps its 30 December date (19 December 2026)

Menindih: D59 (only `watch_until` and the order of the two dates).

**Context.** Results are announced on 23 December and a demo day may follow; a check of the submission material asks that no
date in tracked config ends before 3 January 2027. The hourly host monitor watched the demo until 29 December and had to stop
before `purge_at`, because it purged and removed its own cron line in one step. The purge date, 30 December, is a promise
the site makes to judges (`config/nod.json judge_data_delete_on`, PRD §5.11) and does not move.

**Decision.** `config/monitor.json watch_until` is 4 January 00:00 IST (`watch_days_after_results` 11 after `results_on`).
`scripts/monitor.mjs` purges once on `purge_at` whether or not the watch is still on, keeps watching after the purge, and
removes its cron line only when both are over (`phase` gains `end`). The cron line's end tag moves to `TAMAT:2027-01-05`
(`cron_ends` in the config). The public text is also brought to the evidence: 12 template files, 8 submitted and approved;
ten functions on the live agent, five delivered from a chat so far (`evidence/live/20261219-function-reach.json`); Send
WhatsApp Notification is on the agent; two form sentences that no WhatsApp run has shown («cards» returns the waiting
requests, the guest learns the answer when writing again) are removed until a run shows them (KJ30).

**Check.** `tests/monitor.test.mjs`: the purge day equals `judge_data_delete_on`, both dates fall before the cron end tag,
`watch_until` is on or after 4 January, the phase order in both date orders, and a purge that leaves the cron line while the
watch goes on (red on the old script and the old config). A dry run with the host's `/usr/bin/node` v18 logged health 1.0.4.

**Undo.** Set `watch_until` back to `2026-12-29T00:00:00+05:30` and `cron_ends` to `2026-12-31`; the new `phase` then
behaves as before (watch, idle, purge, done).


## D85. Voice: both remaining routes measured once; the switch stays off (19 December 2026)
**Context.** The voice bonus needs a Kipps voice call. On 18 December the bought-number route answered 400 and the workflow
webhook answered "phone is required" (D56). Two routes were left: the corrected webhook body and `/speech/phone-call/`, the
path the official n8n node uses. KJ27 allows the switch `sla.voice_enabled` on only while a call is tried, and off again in
the same slice unless a real phone rang.

**Decision.** One POST on each route, through the credit guard, to the duty manager on the server's list
(`npm run kipps:voice -- --call --routes=flow_webhook,phone_call --tag=x6`, `evidence/voice/20261219-x6.json`). The webhook
answered 200 "accepted" and took the manager in as the flow's contact, but the flow stays "Not Started": after the call step
was given the voice agent (`npm run kipps:flow`), Kipps' check now names the one missing piece, a phone number of the call
step's own. `/speech/phone-call/` answered 400 "Error creating phone call". No phone rang, so the switch was never turned on
and no deploy was made. The record now separates `accepted` (a 2xx from any route) from `placed` (a 2xx from a phone route);
the script's first output had called the webhook's 200 "placed". A dashboard web call was not made: `voice_decision` answers
only while the switch is on (G-v), so it would have heard "the voice step is off". Buying a voice number stays the owner's.

**Check.** `tests/unit/voice.test.ts` "X6": every `evidence/voice/*.json` says `placed` only when a phone route answered 2xx
(red on the script's first output), and no record carries a number.

**Undo.** `git revert` the commit; the 19 December record stays as a measurement.

## D86. Second video cut: 3:51.8, numbers from evidence, the voice limit said plainly (19 December 2026)
**Context.** The uploaded cut (4:32.6, D67/D68) carries two stale frames: a "4 / 8 templates approved" card (all eight are
approved now, `evidence/templates.json`) and a 3:09 line saying a manager can message the bot for cards, which no WhatsApp run
has shown. The offline suite is 47 of 47 with 17 escalations since X3a (`evidence/suite/offline-202612191819.json`), and the
voice routes were measured on 19 December with no phone ringing (D85). The target for the second cut is 4:00.

**Decision.** Five scenes leave the cut: the manager inbox (`tarik`), the restart-safe timers (`tahan`), the second late-checkout
shot (`auto`, already shown in the opening chat), taught answers (`ajar`) and the idea-sheet list (`wajib`). Three lines are
rewritten and voiced again: the template card names the eight approved templates, the suite card says 47 and 17, and the closing
limits line adds "No phone has rung for the voice call: that needs a voice number, which is a purchase." Every other scene keeps
its narration, its gap and its hold; the start times are recomputed from the new voice lengths. Product frames are shot again
from the hosted 1.0.4. The 15-second live escalation opening and the contact-stage scene wait for runs that have not happened;
the cut says nothing about them. `tests/video-cut.test.mjs` holds the length to `config/submission.json`
`files.video.target_seconds` and the card numbers to `evidence/` (red on the first cut: 272.55 s, 4 templates, 46 scenarios).

**Undo.** `git revert` the commit and render again; the first cut is still on YouTube and stays the linked one until the new
upload replaces it in `kit.config.json`, the README and the form.

## D87. Every video link points to the second cut; the first stays unlisted (19 December 2026)
**Context.** The second cut (3:51.8, D86) is uploaded unlisted at https://youtu.be/KEORZb2CeD0. The README header, its
thumbnail link, the form sheet (`docs/submission/FORM.md`) and `kit.config.json` `video` (read by the home page's judge steps)
still linked the first cut, https://youtu.be/gO8YlHDz_EE (4:32.6), whose 3:09 line says a manager can ask the bot for cards;
`manager_inbox` has 0 calls from any WhatsApp chat (`evidence/live/20261219-function-reach.json`, commit `07bc946`).

**Decision.** Those four places link the second cut and the README label says 3 min 52 s. The first cut is not deleted or made
private: it stays unlisted as the older version, linked from nowhere in the repository. Historical records keep what was true
when written: the 1.0.0 changelog line, D69 and the earlier `evidence/submission/*.json` snapshots are not rewritten; a new
snapshot records the second link.

**Undo.** `git revert` the commit; the first cut is still reachable at its link.

## D88. The reach reading names the last call from a chat (20 December 2026)
**Context.** Since 15:03 UTC on 19 December no call from a Kipps chat has reached the server; Kipps marks them «Could not reach
the external service right now». The `function_calls` table also holds the builder's probes and smoke tests, so «last call»
alone would hide the gap.

**Decision.** `live:reach` adds `last_chat_call`: the last recorded call that carried a guest or manager number, which only a
Kipps chat sends (probes and smoke tests carry none, `sender` = `none`). The reading at 00:06 UTC on 20 December
(`evidence/live/20261220-function-reach.json`) backs one sentence in `docs/LIMITS.md`. No cause is claimed: the server cannot
see where those calls stop. The question was prepared for Kipps through the approval gate; nothing is sent without it.

**Undo.** `git revert` the commit; the reading file stays as a record.

## D89. The seventh try is read back; four re-asked messages are scored apart (20 December 2026)
**Context.** On 20 December (02:13-02:39 UTC) the stand-in ran the seventh step-4 try and asked lr-07, lr-08, lr-15 and lr-20
again after D81. Calls from the Kipps chat reached the server again (9 of 9, HTTP 200) with no change on our side; the cause of the
gap since 15:03 UTC on 19 December is still not visible from the server (D88). `live:read --write` writes one file a day, so a
short re-run would overwrite or mix with a full run of the same day.

**Decision.** `live:read` takes `--tag <name>` and writes `evidence/live/<YYYYMMDD>-<tag>.json`. The re-run is
`evidence/live/20261220-rerun.json` (its send log `evidence/live/20261220-sends.json`): the four re-asked messages each called
`request_action`, 4 of 4, stated beside the second run's 18 of 20, never added to it (KJ7). The escalation steps of the decided
request are `evidence/live/20261220-escalation-w3e7.json` (complete: false, no `guest_answered`) and the try is described in
`evidence/live/20261220-w3e7-attempt.json`. README, the form sheet, `docs/LIMITS.md` and the site's two live-run notes quote
these files; the README and site lines that said no live request had pushed a card now say one did, accepted by Kipps, arrival not
recorded. Two faults seen in the try are left for a separate change: a duplicate reply quotes the internal request id to the
guest, and the guest of a decided request with no contact is not told.

**Undo.** `git revert` the commit; the reading files stay as a record.

## D90. A decision on any request of the stay reaches the guest; duplicate replies drop the internal id (20 December 2026)
**Context.** Two faults from the seventh try (D89). (1) The duty manager decided an older request on the stay (a compensation
complaint) while newer requests were open; X2a (D80) only looked at the stay's newest request, so the guest's next call
(«Any news on my late checkout?», needs_info) carried nothing. A request that ran out to its default and was told to the guest,
then decided from a card, was also never told again. (2) The `duplicate` sentence in `config/lang/*.json` filled
`{escalation_id}`, so the guest read an internal `esc_…` id.

**Decision.** `unansweredDecision` (`src/kipps/functions/answered.ts`) looks at every request of the booking
(`store.forBooking`) that has a decision the guest has not heard since it was made (`guest.answered` at or after `decided_at`);
a request of the same type as the call comes first, else the most recently decided. The `duplicate` sentence in the four
language files says «your earlier request» and is filled with no id; the function result still carries `escalation_id` for the
agent. Tests: `tests/unit/answered-older.test.ts` (seven cases, all red on the code before this change). Not yet shown on
WhatsApp: no live run after this change.

**Undo.** `git revert` the commit and redeploy the previous tag (`deploy/deploy.sh --rollback`).

## D91. The guest's contact is read again by its hashed id; it stopped at waiting_manager (20 December 2026)

**Context.** X2b asks for the guest's Kipps contact after the live run, next to the reading taken before it (X1 (2)). That
first reading searched by the guest's number, which is not kept where the readings are made now.
**Decision.** `npm run kipps:contact -- --tag after --contact <hash>` pages through the plain contact list (at most
`kipps.contacts.snapshot_pages_max` GETs) and matches the contact whose salted id hash equals the earlier reading's; the number is
neither needed nor stored. Unit test: the hash found before finds the same contact after, and another salt finds none (red on
the old matcher). The reading (1 GET, 0 credits) and the comparison with the server's event log are
`evidence/live/20261220-contact-after.json` and `evidence/live/20261220-contact.json`: stage `closed` → `waiting_manager`,
status `backup`, no new tag; the last change was skipped because the deploy at 03:04Z emptied the in-memory numbers (D-N11).
Recorded as it is in `docs/LIMITS.md`; keeping numbers across restarts would undo D-N11 and is not done.
**Way back.** Drop `--contact`; the phone search is unchanged.

## D92. Guest numbers survive a restart: kept in SQLite next to the request (20 December 2026)

Menindih: D-N11 (the part «a guest's number stays in memory only»). Also replaces D91's «keeping numbers across restarts would
undo D-N11 and is not done».

**Context.** On 20 December a deploy restarted the server while a human request was open. The number lived only in memory, so
71 s later the request expired without the guest being told, the contact change was skipped (`no_contact`) and no outcome tag
was added. A demo that a judge may try any day until results cannot lose the guest because a container restarted.
**Decision.** Migration 14 adds `guest_phones` (request id → number, `ON DELETE CASCADE` from `escalations`); a new table
only, no table is rebuilt (`DROP TABLE` appears in no migration, tested). `src/kipps/phonebook.ts` has the shape of the Map it
replaces (get / has / set / delete), so no caller changed. The number stays out of git, events, logs, evidence and the board;
it lives in the private `nod-data` volume next to the requests, and the judge-data purge (`POST /api/admin/purge`,
`config/monitor.json purge_at`) deletes every row and reports `phones`. Tests: `tests/unit/restart-phones.test.ts` opens a
request, closes the database, opens a new desk on the same file and runs the ladder: the guest is messaged and nothing is
skipped (red on the code before: `expected undefined to be` the number); `tests/unit/purge-route.test.ts` checks the purge.
**Undo.** `git revert` and redeploy the previous tag. The table stays and is ignored by the old code; the purge still empties it
only on the new code, so delete its rows by hand (`DELETE FROM guest_phones`) if the old code runs past `purge_at`.

## D93. /board keeps earlier test runs in a closed group (20 December 2026)

**Context.** The live board showed three expired requests from the test runs («Nobody answered», 13 times in the page). A judge
opening the board saw a desk where nobody answers.
**Decision.** `config/nod.json board.archive_before` (ISO time, or `null`). Requests last changed before it leave the waiting and
decided lanes for a closed «Earlier test runs» group under the decided lane (newest first, at most `lane_max` shown, all
counted). Nothing is deleted; the KPIs and the event log still count them, and `evidence/` is untouched. Set to
2026-12-20 07:00 UTC, after the last test run and before the next live run. A date still in the future archives nothing
(the cut is the earlier of the date and now), so a mistyped date cannot hide today's requests. Words in `messages/en.json` and `ms.json`. Unit tests in
`tests/unit/board.test.ts` (the desk fixture freezes the date to `null`, so the owner's date hides nothing there);
`tests/e2e/board-archive.spec.ts` writes one request an hour before the configured date into the e2e server's database and
checks the group on WebKit iPhone 13 and Chromium 1440, opened, in Malay at 320 px with no overflow.
**Undo.** `archive_before: null` and redeploy.

## D94. The demo is watched through 7 January; the judge credit reserve stays locked as long (20 December 2026)

Menindih: D84 (watch until 4 January, cron line `TAMAT:2027-01-05`) and D29 (the judge credit reserve locked until 3 January).

**Context.** The organisers moved the deadline (17 December) and the results date is not announced; the submission checker's
floor for dates in tracked config is 6 January 2027.
**Decision.** `config/monitor.json watch_until` 2027-01-07 00:00 IST, `cron_ends` 2027-01-08 (the host cron line's `TAMAT`
moves with it); `config/budget.json judge_reserve_locked_until` 2027-01-07 23:59 IST. The purge keeps its promised day
(30 December, `judge_data_delete_on`). Test floor in `tests/monitor.test.mjs` moved to 7 January.
**Undo.** Put the earlier dates back.

## D95. One voice number is bought with platform credits; the judge reserve goes from 300 to 200 (20 December 2026)

Menindih: D-N05 and PRD §5.8 (the part «a judge reserve of at least 300 credits»), D40 («no number is bought»).

**Context.** The voice agent «Nod Duty Call» cannot ring a manager without a number bought in Kipps (`did_number`, D40,
`evidence/voice/20261218.json`). Kipps sells a number as a monthly add-on paid from platform credits, not money
(docs.kipps.ai/phone-number). The price was read on the dashboard first, without buying: 540 credits a month, the same for every
country, Malaysia offered; the wallet held 882.70 credits (`evidence/spikes/S8-price.json`). With the reserve at 300 the guard
floor (reserve + 50 margin) would sit at 350, above the 342.70 left after buying, and every guarded use, the manager call
included, would be refused.
**Decision.** `config/budget.json judge_reserve` 200, `voice_number_credits_per_month` 540. A reserve under 300 is refused by
the config check unless that price is set, and a unit test reads it back from the evidence file and checks balance minus price
is at least 250. The guard floor becomes 250; judge mode on WhatsApp keeps working below it. One number only, attached to
«Nod Duty Call»; it calls only managers in the private manager list, 11:30 to 22:30 Malaysia time. `sla.voice_enabled` stays
false until the number is attached and one real call is recorded.
**Status.** Price read and reserve lowered; buying and attaching the number is a dashboard step done by a helper session.
**Undo.** Reserve back to 300, drop `voice_number_credits_per_month`; cancel the number's subscription on the dashboard after
the results (planned anyway).

## D96. The bot number's two-step PIN is left as Kipps set it (20 December 2026)

**Context.** If Meta asks to verify the bot number again, a number without a two-step PIN can be taken over, and the rented
number can no longer receive an SMS code (the rental was a one-time code). The plan was to set a PIN through the Cloud API.
Measured read-only (`evidence/spikes/S10-two-step.json`, 0 credits): the number is `CLOUD_API`, `CONNECTED`, `VERIFIED`,
`LIVE`. Meta's registration call requires a 6-digit pin and makes it the two-step PIN, so the number already has one, chosen
during Kipps signup. Kipps does not return it; its dashboard has a «Re-Register» action that presumably needs it (inferred from the PIN that Meta's register call requires).
**Decision.** Nod does not call `POST /<phone-number-id>` with a new pin. Overwriting it would leave Kipps holding a PIN that
no longer matches, so «Re-Register» would presumably fail at the moment it is needed. No PIN is stored in Nod.
**Status.** Two-step verification on; the PIN is the one Kipps used. Written in `docs/LIMITS.md`.
**Undo.** Set a new PIN with `POST /<phone-number-id>` `{"pin": …}` and keep it in `state/` (0600); re-registering then has
to be done with that PIN, not from the Kipps dashboard.

## D97. Voice notes stay out of Nod's promise; no own speech-to-text key is added (20 December 2026)

**Context.** The first voice note (19 December) got the platform line "voice messages are not properly configured". On 20
December the agent's "Enable Voice notes support" switch was turned on (no key or payment asked) and the same clip was sent
again: same line, no transcript, no function call (`evidence/live/voice-note-20261220.json`).
**Decision.** Nod stops here. It does not add an own speech-to-text provider key (a paid credential outside the entry's
budget) and does not claim voice notes anywhere; `docs/LIMITS.md` states both read-backs. The switch is left on, since a voice
note costs credits only when one is sent.
**Undo.** Turn the switch off in the Kipps dashboard (Agents > Nod Desk > AI).

## D98. The ninth try is read back; a failed call is sent once more before a try ends (20 December 2026)

**Context.** In the ninth try (09:35 UTC, v1.0.8) «judge mode» reached the server; the late-checkout ask two minutes later and
«cards» were marked «Could not reach the external service right now, please try again in a moment» in Kipps and never reached
it, so no request was opened (`evidence/live/20261220-w3e9-attempt.json`). Checked on the server: no container restart, no
refused or wrong-method line, no rate limit on the proxy route, health answering in under 0.2 s from outside. Where the calls
stop is not visible from here; the Cloudflare security events need a permission the read-only token does not have.
**Decision.** No server change: there is no measured fault on our side to fix. `docs/LIMITS.md` says nine attempts.
`docs/LIVE-RUN.md` adds one rule for the stand-in: after a «Could not reach» failure, wait one minute and send the same message
once more, as Kipps's own text asks; a second failure ends the try. The tenth try runs on the same recipe.
**Undo.** Remove the LIVE-RUN paragraph; the evidence file and LIMITS lines stay as a record.

## D99. The tenth try is read back; the eleventh starts in the morning window (20 December 2026)

**Context.** In the tenth try (15:48 UTC, v1.0.8) «judge mode» reached the server; the late-checkout ask was marked «Could not
reach the external service right now» in Kipps, sent once more a minute later under the D98 rule, and failed again. Neither call
reached the server and no request was opened (`evidence/live/20261220-w3e10-attempt.json`). Checked on the server: no restart, no
log line, and a POST of the same body shape to the public function path (wrong path secret) reached the server three times out
of three from the host. The server's call rows show a time pattern: the runs that started at 03:16 UTC on 19 December and
02:15 UTC on 20 December got every call through (21 and 9), the first after a `judge_mode` call, so `judge_mode` does not stop
the later calls; every try since 19 December 11:52 UTC that ran between 07:54 and 17:11 UTC got at most two through. The run
that started at 09:11 UTC on 18 December is a counter-example: it fell inside those hours and got all 13 calls through, so the
hour of day is not shown to be the cause (twelve windows in all: three good runs, nine tries with at most two calls).
**Decision.** No server change: the fault is still not on a path the server can see. `docs/LIMITS.md` says ten attempts and
states the pattern as a pattern, with the 18 December counter-example. As a trial only, the eleventh try keeps the recipe and
starts between 02:00 and 03:30 UTC on Monday 21 December
(10:00 to 11:30 Malaysia time); `docs/LIVE-RUN.md` names that window. If it fails in that window too, the window rule is wrong and
is removed with the twelfth try.
**Undo.** Remove the LIVE-RUN window paragraph; the evidence file and LIMITS lines stay as a record.

## D100. The duty manager can decide by typing a short code in the bot's chat (21 December 2026)

**Context.** A manager decides on the page behind the card's signed link (D-N02). Judges asked for a decision made inside
WhatsApp itself. The bot has one number and the rules forbid a second WhatsApp integration, so the manager writes to the same
bot. A typed «approve» alone would let any guest approve their own request, so a reply needs both a proof of who sent it and a
proof of which card it answers.
**Decision.** A new ungated API function `decide_request(choice, code, note, phone)` and agent rule 13. Every request has a
four-digit code (`config/nod.json decide_reply.code_digits`): HMAC-SHA256 with `NOD_LINK_SECRET` over the request id and the
code's expiry, which is the first card's time plus the link lifetime (`links.ttl_min`). The code is printed next to the link in
the manager's inbox list (`manager_inbox.line`) and at the end of the judge-mode reply (`decide_reply.code_line`); the WhatsApp
templates are unchanged (a new body would need Meta's review again). The server accepts a reply only when the sender is a
manager in `state/managers.json`, or the judge-mode chat that opened the request (its sandbox stay or the number stored with
the request, D92), and the code matches that request, has not expired and was not spent. A spent code is a row in `link_uses`,
like a spent link, written in the decision's own transaction. Four digits are only 10 000 codes, so after `decide_reply.wrong_max`
wrong codes a request takes no more (`reply_codes`, migration 15; OWASP guidance on short one-time codes). A sender who is
neither manager nor judge chat is refused before the code is looked at and never counts against that limit, so a guest can
neither approve their own request nor lock the manager out. Refusals write the reason only (`decide.reply_refused`, one
console line); the code and the number are never logged. Change takes the offer the note names, else asks for one; decline
takes the named reason, else the type's first. The decision itself goes through `decideAs`, the same path as the page.
**Undo.** Remove `decide_request` from `FUNCTIONS`, `kipps/functions.json`, rule 13 and the dashboard; drop `{code}` from
`manager_inbox.line` and the code line from the judge reply. The `reply_codes` table can stay empty.

## D101. The eleventh try completes the loop; an old sandbox stay code becomes the sender's current stay (21 December 2026)

**Context.** The eleventh try (02:19 UTC, v1.0.8, in the D99 morning window) got all four calls to the server. The late-checkout
ask opened a request, the duty manager approved it from the link 139 s later, and the request was executed and closed. Meta
refused the notices and the rating question again (131042), so the guest heard nothing by itself; the guest's next message,
with no booking code, carried the decision back and the agent told the guest in the same chat, 505 s after the ask
(`evidence/live/20261221-w3e11-attempt.json`, `evidence/live/20261221-escalation-complete.json`). The window rule therefore
stays a trial: it fits, it is not a cause. Then a towel request arrived with the code of the tester's sandbox stay from
19 December, which the agent took from earlier in the chat. The server served that stay and answered its unheard decision of
20 December (dinner on the house) in front of the towel question. `guest_context` was not called, so the agent reading Kipps
Contacts back is still not shown.
**Decision.** In `request_action` and `answer_lookup`, a judge sandbox code (`judge.code_prefix`) that is not the sender's
current sandbox stay is replaced by that stay (`currentStayCode`, event `desk.judge_stay_replaced`). Codes of real bookings, a
call without a number, and a sender with no current stay are kept as passed. Test: `tests/unit/judge-by-phone.test.ts` (red on
the code before). No server restart for it now; it ships with the next deploy. `docs/LIMITS.md` says eleven attempts, complete
on the eleventh on one phone, and keeps the template refusal.
**Undo.** Remove `currentStayCode` and its two calls; the evidence files stay as a record.

## D102. Video v3 opens with the eleventh try and reuses the recorded narration (21 December 2026)
**Context.** The second cut (3:52, D86) opens with the second run, where the guest was never told the decision, says «which is a
purchase» about the voice number, and has no part named for the form's «UI and backend». The eleventh try (D101) is the first
escalation that went all the way round on WhatsApp. The narration is the owner's recorded voice; no new line is voiced.
**Decision.** Third cut, 3:32: the opening is the eleventh try (chat crop, then the decision page from its link) over the existing
`nod` and `cuba` lines, followed by a card with no voice that shows the run's numbers and the tester's Kipps contact after it. The
Kipps dashboard scenes carry the label «UI: set up in the Kipps dashboard», the server scenes «Backend: Nod's server». Two lines
are left out because neither was seen in a live chat: `kenal` (a returning guest read back; `guest_context` was not called) and
`templat` (the template test send; Meta refuses delivery with 131042). `jujur` is cut after «reached the manager»
(`scripts/video-trim-line.py`: same recording, cut between two words, cached under `jujur2`), and a second card with no voice lists
what is not live. New captures come from the try's frames through `video/chat.json` (`scale`, `autocontrast` for a frame taken
while a dialog faded in).
**Undo.** `git checkout` the `video/` sources of the commit before this one and rebuild; the second cut stays unlisted on YouTube
and stays linked until the third is uploaded and linked.

## D103. The opening chat crop shows the masked link in English (21 December 2026)
**Context.** The eleventh-try captures masked the decision link at capture time with a Malay placeholder. The third cut opens on
that chat, so the first frame a judge sees carried a non-English word in an English video.
**Decision.** `video/chat.json` gains `relabel` for a crop: a masked span in source pixels is redrawn as `<link /d/>` in the link
colour with its underline, and the rest of that line slides left to close the gap (`scripts/video-chat-crop.py`, font path as an
optional second argument; Roboto was used to match WhatsApp Web). The link stays masked; only the placeholder's words change. A
test requires every crop that shows the decision link to carry an English relabel inside the crop. The narration line «On the demo
site, one tap approves it» stays: in the real run the decision was taken on the demo site's decision page, which is the next shot.
**Undo.** Drop `relabel` from `video/chat.json`, re-run the crop script and rebuild the video.

## D104. The form's judge-route sentence names the agent's real trigger and counts toward the word limit (21 December 2026)

**Context.** X12 (KJ27) puts the judge route in the submission form only: one sentence after the «How you used Kipps» answer,
with the Nod Desk number. The number may not enter the repo (D-N11), so the form tool appends the sentence at fill time and reads
the number from a file outside git. The planned wording said «with the word judge», but the agent starts judge mode on the message
«judge mode» (`kipps/agent.md` rule 9); a judge who sends only «judge» would not get the sandbox stay.
**Decision.** The sentence reads «Message {number} with the words judge mode: you play the guest and the duty manager in one chat;
the decision link arrives in the reply.» It lives without the number in `config/submission.json` (`suffix` on the Kipps answer);
`npm run submission:snapshot` adds its words to the answer's count (412 + 25 = 437 of 450). A test reads the trigger from
`kipps/agent.md` and requires the sentence to name it, hold one `{number}` slot and no digits; another requires the suffix to push an
answer over the limit when the block alone would fit. The form tool's copy was set to the same words.
**Undo.** Remove `suffix` from `config/submission.json`; the snapshot then counts the block alone.

## D105. The README, form and site link the third cut (21 December 2026)

**Context.** The third cut (3:32.3, D102 + D103) is uploaded unlisted at https://youtu.be/AlM8BeLItiQ (oEmbed 200). The README
header, its thumbnail link, the form table and `kit.config.json` still pointed at the second cut (D87).
**Decision.** All four now link the third cut and the README label says 3 min 32 s; the video script says the second cut stays
unlisted and is linked from nowhere. The site reads the link from `kit.config.json`, so the live page changes with the next
deploy, which waits for the deploy freeze around the agent's function-host change to end.
**Undo.** Put https://youtu.be/KEORZb2CeD0 and «3 min 52 s» back in those four places.

## D106. The licence adds a showcase grant (21 December 2026)

**Context.** The official hackathon terms say entrants own their work and that Kipps.AI may showcase winning and selected
submissions on its channels with attribution, with no commercial rights transferred. The licence (D-N12) granted judging only.
**Decision.** `LICENSE` keeps «All rights reserved» and the judging grant and adds one paragraph: Kipps.AI may showcase the
repository, the demo video and the screenshots on its channels, with attribution, for this event; no other rights, including
commercial rights. The README badge and Licence section say the same. It stays a closed licence, not an open-source one.
`tests/unit/licence.test.ts` holds both grants, the badge and the section.
**Undo.** Remove the paragraph and put the old badge (`licence-proprietary, judging grant`) and section sentence back.

## D107. The form's Kipps answer states the 21 December run in seconds and drops the n8n sentence (21 December 2026)

**Context.** The form's «How you used Kipps» answer said only that one request had run end to end. The try file for 21 December
(`evidence/live/20261221-w3e11-attempt.json`, `decision`) records the manager's Approve 139 s after the ask, and the guest's answer
came in the same chat when they next wrote. The new wording also said «not yet run inside n8n» about the n8n flow, which made the
answer 444 words; with the fill-time judge-route sentence (25 words, D104) that is 469, over the form's 450.
**Decision.** The answer takes the new wording, with «one of ten API functions», «139 seconds after the ask» and the honest
template sentence («the card, the reminders and the rating question don't arrive on their own yet»). The n8n sentence is dropped
from the form (425 + 25 = 450 words); the README keeps the n8n flow and its limit («not run inside an n8n instance»). The README's
Limits row names the 21 December approval in seconds; two image descriptions were shortened to stay within 2,100 words.
Sentences that need evidence not yet in the repo (templates arriving, a voice approval, a reply decision, the security report)
are added only by the rows that produce that evidence.
**Undo.** Put the D104 answer back between the `kipps` markers and restore the README Limits row.

## D108. A known number with a current stay is not asked for a booking code (21 December 2026)

**Context.** Judges asked that a guest who writes again from the same number be recognised without a booking code. Agent rule 12
already called `guest_context` (D38), but it ended «It confirms no booking: before any booking action call `lookup_booking` as in
rule 3», so a returning guest was still asked for the code and last name, and rule 3 asked for them before every booking action.
`guest_context` answers `room`, `guest_lang` and `stage` (`config/nod.json` `kipps.contacts.read`), never the booking code.
**Decision.** Rule 12 now applies to a first message without a booking code, as the first action unless a rule with a fixed first
action applies (6, 7, 9, 11, 13). On `returning` with a `room` the agent never asks for the code or last name, answers in the
stored `guest_lang` (rule 1 wins when the guest writes in another language), names the room, and sends a request to
`request_action` with `phone` and no code, asking only for a field a `needs_info` result names. Rule 3 names rule 12 as its one
exception. The server is unchanged: a request with the sender's number and no code already gets that sender's stay
(`judge.by_phone`, D49), and nothing private is returned without a code. A test in `tests/kipps.test.mjs` holds both rules.
The live check (the agent calling `guest_context` from a chat) is row Y11; the README sentence that it has not been called from a
chat stays until that run's evidence exists.
**Undo.** Restore the D38 wording of rules 3 and 12 in `kipps/agent.md` and drop the R11a test.

## D109. Slide 5 leads with the live run on WhatsApp (21 December 2026)
**Context.** Slide 5 of the demo-day deck was «Escalation, measured offline» (47 of 47, 17 of 17, 0 wrong escalations). Since
then one late checkout ran end to end on WhatsApp on 21 December: approved from the link 139 s after the ask, the guest answered
in the same chat 505 s after the ask after writing again, and the guest's Kipps contact moved to `closed`
(`evidence/live/20261221-escalation-complete.json`, `evidence/live/20261221-contact-after.json`, docs/LIMITS.md).
**Decision.** Slide 5 is «Escalation, live on WhatsApp» with those three readings; the offline suite stays as the footnote.
Slide 6 lists what still holds: Meta refuses every template (131042), nine tries got at most two calls through with no measured
cause, the voice call is switched off. The deck's sources gain docs/LIMITS.md and the two 21 December files, so the build
fails if a number on the slides leaves them. docs/PRESENTATION.md follows the slides. When the function-host measurement or
template delivery changes the evidence, slide 6 is rebuilt from it.
**Undo.** Restore slides 5 and 6 and the source list in `deck/kandungan.json` from the commit before this one and rebuild the deck.

## D110. The agent's functions stay on a DNS-only host name (21 December 2026)
Menindih: D99 (the morning-window rule for live tries)
**Context.** From 19 December 11:52 UTC nine tries on the proxied name `nod.sasateguh.com`, all between 07:54 and 17:11 UTC, got
at most two function calls through each; later calls were marked «Could not reach the external service right now» with no row
on the server, and D99 could only state an hour pattern with a counter-example. On 21 December a second name,
`nod-api.sasateguh.com`, was added with DNS only (no Cloudflare proxy) and a router for the path prefix `/api/kipps/` alone; the
site, `/try` and `/board` stay on the proxied name. All ten API functions of the Nod Desk agent were moved to it. Three tries
inside 08:00 to 17:00 UTC (08:38, 09:07 and 09:30 UTC) got every call through: 4 calls, 4 rows on the server, none marked
failed in Kipps; in the second try a call came three minutes after the first, where the eighth to tenth tries had failed
(`evidence/live/20261221-function-host.json`).
**Decision.** The functions stay on the DNS-only name and `kipps/functions.json` names it. The cause of the daytime failures is
taken to be the proxy path, by the rule set before the tries (every call through in at least two of three tries). The trial
morning window of D99 is dropped from `docs/LIVE-RUN.md`. What is not yet shown: the agent did not call `request_action` in these
tries (twice it answered from the chat history), so the escalation call itself has not run on the new name; the voice agent's
one function stays on the proxied name because the dashboard did not save the change, and voice calls are off. The server is
unchanged and nothing private is exposed: the new name serves only the function path, which needs the path secret.
**Undo.** Paste the old function URLs back in the Kipps dashboard (one per function), restore the host in `kipps/functions.json`,
and remove the router for the DNS-only name.

## D111. The agent reading the contact back is still not shown; no new claim (21 December 2026)
**Context.** D108 added agent rule 12 (call `guest_context` first on a message without a booking code). It was pasted on the
live agent and saved at 10:01 UTC on 21 December; one message from the same guest chat, «What's happening with my request?»
with no code, followed at 10:03 UTC. The agent did not ask for a code or last name and answered in English, but it treated the
question as a new request: one `request_action` call reached the server (200, `needs_info`, the phone sent by the platform) and
no `guest_context` call did (`evidence/live/20261221-guest-context-try.json`, read from a read-only copy of the database).
**Decision.** Y11 is skipped with this measurement, as its row says. The README line «`guest_context` not yet called from a
chat» stays, no `*-contact-read.json` file is written, and `docs/LIMITS.md` records the try. The server is not changed: making
`request_action` answer a status question would hide the agent's choice rather than show the contact being read.
**Undo.** Delete the evidence file and the LIMITS sentences; nothing on the server or the live agent depends on them.

## D112. Voice notes stay out after the agent page's choices are read (21 December 2026)
**Context.** Y6 was reopened to check whether the agent page offers a speech-to-text choice that Kipps runs and bills in
platform credits, with no paid key of our own. Read on 21 December (nothing changed): there is no separate provider list;
the voice-notes switch hands notes to the agent's model; the agent was already on openai GPT 4.1 with no own key, which is
that managed choice. One Hindi clip sent at 10:05 UTC, more than a day after the switch was turned on, got the platform line
"voice messages are not properly configured", no transcript and no function call
(`evidence/live/voice-note-20261221.json`).
**Decision.** Y6 is skipped with this third measurement. D97 stands: no own OpenAI or Gemini key is added, voice notes are not
claimed, and `docs/LIMITS.md` lists the choices the page shows.
**Undo.** Delete the evidence file and the LIMITS bullet; nothing on the server or the live agent depends on them.


## D113. Deciding by a reply is not claimed after one live try; the function is told to be called first (21 December 2026)
**Context.** Q3b put `decide_request` (D100) on the live agent at 10:39 UTC on 21 December and tried it once in a judge-mode
chat. The late-checkout ask reached the server (`request_action`, `sent_to_manager`) and its reply showed the four-digit code.
The «approve» reply with that code reached no function: no `decide_request` row in the Kipps inbox, none in the server's
`function_calls`, no code try recorded. The agent answered on its own that the request was approved; the server never recorded
a decision, the fast-clock ladder ran and the request expired as a decline. The guest notices failed with Meta code 131042
(`evidence/live/20261221-decide-try.json`). This is the same pattern as D111: a numbered rule pasted into the instructions did
not make the agent call the function it names.
**Decision.** No text claims deciding by a reply; README says the function is on the live agent and not yet called from a chat.
Agent rule 13 now also says the agent never answers such a message itself, and the function's own description starts with when
to call it (the form that `judge_mode`, which is called reliably, already uses). Both reach the live agent only when the
dashboard is updated in a second try; until then LIMITS states the measured outcome. The false «approved» line is listed in
LIMITS as an agent behaviour the server cannot stop: the server's own notice to the guest is the source of truth.
**Undo.** Revert the rule-13 sentence and the description; delete the evidence file and restore the LIMITS bullet.

## D114. The bot no longer asks for a typed decision; the signed link is the way to decide (21 December 2026)
**Context.** The D113 wording (rule 13 and the function description) was pasted on the live agent on 21 December, saved at
12:04 UTC, and deciding by a reply was tried a second time in the same chat. «judge mode» and the late-checkout ask were both
answered from the chat history: no `judge_mode`, no `request_action`, no code, so no «approve» could be sent. The agent wrote
that the late checkout had already been approved (`second_try` in `evidence/live/20261221-decide-try.json`). Two tries out of
two ended with an approval the server never recorded. An invitation to type «approve» is an invitation to get that false answer.
**Decision.** `decide_reply.code_line` is empty and the schema allows that; the judge-mode reply ends with the decision link.
The head of the manager's list asks to open a link; each line keeps its code as a reference. `decide_request`, the codes and
agent rule 13 stay, so a manager who types a decision anyway is still served. Tests fail if either text asks for a typed
approval again. This does not stop the agent answering from an old chat history; that needs a rule that a function is called
on every message. It reaches the hosted demo with the next deploy.
Supersedes the printed invitation of D100, not its checks.
**Undo.** Put a text with `{code}` back in `decide_reply.code_line` and the old `manager_inbox.head` in `config/nod.json`.

## D115. A function first on every message; a status question is never a new request (22 December 2026)
**Context.** On 21 December the live agent answered «judge mode» and a late-checkout ask from the chat history with no function
call (D114), and took «What's happening with my request?» as a new request instead of reading the contact (D111). A judge who
repeats a message in one chat would meet the same fault. Rules 2, 9 and 12 already forbade it, each inside a long list.
**Decision.** `kipps/agent.md` opens with one short rule above the numbered ones: choose and call a function first on every
message, treat earlier answers in the chat as out of date, never repeat an earlier approval. It has no number, so the
references to rules 1 to 13 stay valid. The descriptions of `guest_context`, `judge_mode`, `request_action` and `check_status`
start with when to call them, the form D113 chose. A question about how a request went calls `check_status` when the message
carries a code («status <code>») and `guest_context` when it does not, then `check_status` if the chat has a code. The server
is not changed: `request_action` and `answer_lookup` still carry an unheard decision (D80), so a guest whose agent does not
follow this wording is told on the next ask.
**Not shown.** The wording is not on the live agent until it is pasted; no text claims an effect before a live reading.
Supersedes the sentence of D80 that sent a status question to `request_action`, not the decision carried on its answer.
**Undo.** Remove the opening rule, put the D80 sentence back in rule 5 and restore the four descriptions.

## D116. After a judge-mode decision the page leads back to the guest's chat (22 December 2026)
**Context.** In judge mode one person plays the guest and the manager. The decision page ended at «Decision made», so the
person had to find the chat again and guess what to write before seeing the guest's side of the answer.
**Decision.** Once a request of a judge-mode stay is settled, `/d/<token>` shows «Back to the guest chat»: a wa.me link with
«status <code>» typed in, the message agent rule 5 sends to `check_status` (D115). The code is the stay's booking code, which
is short and already in the chat; when the stay has a newer request, `check_status` would answer with that one, so the link
carries the request's own id. The number is the runtime value `NOD_WA_NUMBER`; without it there is no button. A request from
any other booking gets no button, and its page never contains the number. The words are in `messages/`.
**Not shown.** That the live agent calls `check_status` on this message: the wording of D115 is not pasted yet.
**Undo.** Remove `components/product/judge-return.tsx` and its line in `app/d/[token]/page.tsx`, and `chat_code` in the brief.

## D117. The voice step can wait for a call in the browser: route `web_call` (22 December 2026)
**Context.** No phone can ring for the manager without a bought voice number (D40, D85, D95), and the owner has not bought one.
The Kipps dashboard can start a call with the voice agent in the browser, without a number, but `voice_decision` answered
`gate_closed` while the switch was off, and such a call has no room name to read the escalation id from.
**Decision.** `kipps.voice.route` may be `web_call`, and now is, with `sla.voice_enabled` on. When the voice step comes due
the request enters the state `voice` and `voice.waiting_web_call` is logged; the server sends no HTTP request and queues no
call for n8n. `voice_decision` accepts a call without an id and then decides only when exactly one request is at the voice
step; none or several is a plain answer with nothing recorded. A judge-mode request plays its own manager, so it is neither
counted nor decidable by voice, with or without an id. The voice agent's instructions say to leave a missing id out, never to
guess it, and not to invent a request it was not given. The pages say «Voice step» instead of «Manager called», with «No phone
rings» beside it; no guest text mentions a call.
**Not shown.** No spoken decision has come from Kipps yet, and the new instructions are not pasted on the voice agent.
Supersedes the switched-off state of D-N19, not its phone routes.
**Undo.** `sla.voice_enabled` false; or `route` back to `flow_webhook` once the flow has a voice number.

## D118. The form's Kipps answer says how the contact ended and why Meta refuses the templates (22 December 2026)
**Context.** The answer stopped at the guest being told, and gave error 131042 without its cause. Both facts were already on
file: the contact reading after the 21 December try, and the billing currency missing on the WhatsApp Business account.
**Decision.** The answer now says the guest's Kipps contact closed with the approval tag and that 131042 is a billing setting.
To stay within 450 words with the judge-mode sentence, it no longer repeats what the card says was tried or the check after a
repair; both still work. A test allows the contact sentence only while the form cites a reading that shows it.
The answer counts 15 platform issues, one more than the wording first drafted for it: the draft predates row 15 of
`docs/KIPPS-FEEDBACK.md` (21 December). A test now ties that number to the rows of the table.
Supersedes the wording of D107. Nothing about voice, voice notes or template arrival is claimed: no evidence file shows them.
**Undo.** Restore the block between the `kipps` markers in `docs/submission/FORM.md` and drop the test.

## D119. The README opens with the promise, three live proofs and the judges' path (22 December 2026)
**Context.** At 2,096 words the README put its strongest evidence, the approval on WhatsApp and the contact read back, below the
tables, and said a contact had been written live once, with a fictional number. Later readings show more than that.
**Decision.** The first 15 lines hold the one-sentence promise, three proofs that each link a file in `evidence/live/`, and what
to press in two minutes. The README stays under 1,700 words: the pages table is in `docs/JUDGE-GUIDE.md`, the misses of the
19 December run are in `docs/LIMITS.md`, and the README keeps five limits. The contact and stage rows now cite the readings of 20
and 21 December. The line «numbers stay in memory» is gone, because D92 keeps them in the server's private database. A test
holds the length, the three links and the figures against the files they cite.
**Undo.** Restore the README of v1.0.10 and drop `tests/unit/readme-top.test.ts`.

## D120. The fourth video shows only replies that worked, and pins every chat crop to its frame (22 December 2026)
**Context.** Version 3 had a black panel for five seconds near 3:00, ten seconds without voice, and a failed Hindi reply under a
line about languages. The cause of the first and the last was the same: later test runs saved captures under the frame names of
the 19 December run, so the crop boxes fell on other chats, or outside a smaller image, which the image library fills with black.
**Decision.** `video/chat.json` holds the size and SHA-256 of the frame each box was measured on; the crop script stops on another
file or a box outside it, and tests check the same data. The cut is 3:28.0: the problem over a real message first, then the
21 December escalation, the Kipps dashboard, the server with a rule from the config file, the languages, the numbers and the
limits. The failed replies are not hidden: the narration gives 18 of 20 and 3 of 5, and `docs/LIMITS.md` lists the misses.
A message at 21:58 UTC the same day got the contact read back (`evidence/live/20261221-contact-read.json`), so that scene replaces
the line that said it was missing, here, in the README and in `docs/LIMITS.md`; it is one message in one chat.
Every scene has a voice line, from the same recording: `scripts/video-trim-line.py` now also cuts a run of words from the middle.
Framed images carry their size: without it the first render placed seven scenes off centre, as the images loaded late.
Supersedes the scene order of D102. Scenes for the voice test, voice notes or delivered templates wait for their evidence files.
**Undo.** Restore `video/` from v1.0.10; version 3 stays unlisted and linked until version 4 is uploaded.

## D121. In judge mode the same ask again opens a new request with its link (22 December 2026)
**Context.** The D115 wording was pasted on 21 December and tried in the old test chat. «judge mode» was still answered from the
history. The late-checkout ask did call `request_action`, with the code of a stay from an earlier day, and the server took it for
«how did my request go?» (D80): it told the default of a request that had run out hours before. No request, no link, nothing to
approve (`evidence/live/20261221-judge-loop.json`). Asking once more would have been worse: a request that ran out to a decline
still counted as open, so the answer was «already with the manager», for any guest, though no manager could decide it.
**Decision.** The fix is on the server, because three wordings of the instructions did not make the agent call `judge_mode` in a
chat with history. In judge mode, the same ask after a decision older than `judge.decision_fresh_min` (15 minutes) opens a new
request; the old decision is logged as `guest.superseded` and not told later. A request that ran out within that time is told in
one sentence and opened again in the same answer. A manager's decision within that time is still the whole answer, so the loop
of the eleventh try is unchanged. An ask that is still open shows its decision link again. For every guest, a request that ran out
to a final default no longer blocks the same ask; one that stays open for the manager still does.
Other guests always hear the decision first, however old. Supersedes D80 for judge mode only.
**Not shown.** The new behaviour on WhatsApp; one repeat of the session is planned, and `docs/LIMITS.md` says so until it is read.
**Undo.** A large `judge.decision_fresh_min` stops new requests after old decisions; the rest is a revert of this commit.

## D122. The README, form and site link the fourth cut (22 December 2026)
**Context.** The fourth cut (3:28.0, D120) is uploaded unlisted at https://youtu.be/VI-k20uzGm8 (oEmbed 200). The README header, its
thumbnail link, the form table and `kit.config.json` still pointed at the third cut, which has the black panel and the failed replies.
**Decision.** All four link the fourth cut and the README label says 3 min 28 s. The third cut stays unlisted and is linked from
nowhere. The site reads the link from `kit.config.json`, so the live page changes with the deploy of that file.
Supersedes D105.
**Undo.** Put https://youtu.be/AlM8BeLItiQ and «3 min 32 s» back in those four places.

## D123. The judge-mode repeat is closed as a limit, without a third fix (22 December 2026)
**Context.** The repeat D121 planned was run once on 21 December (23:02 UTC, v1.0.12) in the same old chat with nothing pasted.
Neither «judge mode» nor the late-checkout ask called a function, so the server change was never reached; the agent wrote that the
late checkout had already been approved, which no manager had done (`evidence/live/20261221-judge-loop-repeat.json`).
**Decision.** The limit is written down with both readings and the work on it stops: the plan allowed one fix and one repeat. Three
wordings of the instructions and one server change have not made the model call a function reliably in a chat full of old answers.
The README counts what the agent wrote («a false approval five times live»): an approval no manager had given for that ask. Two are
from the reply-to-decide tries, one from this repeat, and two from the host-name tries (`evidence/live/20261221-function-host.json`,
first and third), whose file had noted only «answered from the chat history». Other unconfirmed claims (19 December: a manager
said to have been asked) stay in `docs/LIMITS.md` and outside the count. A test counts over every live reading, lists of tries
included, and a reading that notes an answer from the chat history must say whether it claimed a decision. D121 stays in the code: it is right for any ask that does reach the server.
**Consequence.** Later live sessions (the web voice test, the 20-message re-run) should not start in that chat, or their result
measures its history and not the agent.
**Undo.** None needed; this records a measurement.

## D124. The browser voice test opens its own request and scores itself from the server (22 December 2026)
**Context.** The voice step has waited for a call in the browser since D117, and no spoken decision has been recorded from Kipps.
The test needs one request at the voice step. The old test chat answers from its history (D123), so asking there may open nothing.
**Decision.** `npm run voice:test -- --open` opens the request through the server's own function route, for a fictional stay and
without a guest number; the evidence says it did not come from WhatsApp. It refuses while any request waits, since a browser call
names none. The manager speaks through a recorded text-to-speech clip in a stock voice. The result is read from the server: a pass
needs the request closed by the voice agent during the call. Only a pass may be named `<date>-web-test.json`; other tries are kept
as `-web-test-failed-<try>.json`. The two tries use two stays, because a decided request answers the same ask again (D80).
**Not shown.** A pass. Rehearsed on a copy of the live database with a fake Kipps only.
**Undo.** Remove the script and the `voice_test` block; the server does not read either.

## D125. An own-key model may be tried on the live agent, with going back as the default (22 December 2026)
**Context.** D97 and D112 left voice notes out because an own key meant a paid credential. A Gemini key without billing costs
nothing, so the reason no longer holds. The agent has one model for every chat, though, a judge's included. Google's free tier
does not print one table of limits; it sends you to AI Studio for your own. Two sites that read theirs in December 2026 report 20
requests a day for the Flash models and 500 for 3.5 and 3.1 Flash-Lite (tadadakcode.com/posts/gemini-api-free-tier-limits,
www.scriptbyai.com/gemini-api-rate-limits). One guest message takes more than one request when a function is called.
**Decision.** One trial, by the recipe in `docs/LIVE-RUN.md` (Model trial). Only the two Flash-Lite models are tried, and only
when the project's own limit reads 500 a day or more. `npm run model:trial` gives the verdict from the server's function calls and
the tester's sheet: the model stays only when the voice note is understood and all five typed messages hold. Otherwise the
managed model goes back in the same session. The word "understood" is in the file name only after a kept trial.
**Not shown.** Any result: the trial has not run. D97 and D112 stand until a kept trial is recorded, in a decision of its own.
**Undo.** Remove the script, the `model_trial` block and the section; the server reads none of them.

## D126. The voice bonus is claimed as one web test call (22 December 2026)
**Context.** The test of D124 ran twice. Try 1 saved nothing: the URL of `voice_decision` on the voice agent still held the
placeholder `{NOD_FN_SECRET}`, and the server refused both calls. With the URL corrected, try 2 closed the waiting request.
**Decision.** README, form, judge guide, limits and site say «web test call», «recorded voice» and «no phone rang», and cite
`evidence/voice/20261222-web-test.json`; a test holds them to it. The failed try stays on file with its cause. The form's 450 words
left no room, so the ladder and the offline-suite sentences were shortened; no figure was dropped. `sla.voice_enabled` stays on.
**Found while reading back.** The reader gave try 1 the function call of try 2, because a browser call names no request. A call after
the end of the test call is now left out, with a test.
**Not shown.** A phone call, a request read out by the agent, or a guest told by this route.
**Undo.** Put back the earlier sentences; the server did not change.

## D127. The deck shows the browser voice test and names the false approvals (22 December 2026)
**Context.** Slide 6 and the talk still said the voice call was switched off. Since D117 the voice step is on, as a browser test,
and D126 has a pass on file. The slide also left out the false approvals the README counts (D123).
**Decision.** Slide 5 gains the 18 seconds of the web test call; its footnote says the test ran in a browser, not on WhatsApp, and that
a script opened the request. Slide 6 names the five false approvals and the missing voice number. A test ties the slides and
the talk to the voice evidence, and the committed PDF to the slide source it was built from.
**Not shown.** A voice note or a new 20-message run: neither has a result on file, so the deck says nothing about them.
**Undo.** Put back the earlier `deck/kandungan.json` and rebuild the PDF.

## D128. The trial model is not kept; the live agent stays on the managed model (22 December 2026)
**Context.** The trial of D125 ran once, on `gemini-3.5-flash-lite` with an own free key and a limit of 500 requests a day. The Hindi
voice note opened a request for 4 pm, the hour that is only spoken. The five typed messages after it got replies, but the server
recorded no function call for any of them (`evidence/live/voice-note-20261222-model-trial.json`).
**Decision.** Go back, as D125 says: a model that answers without calling the server cannot carry judge mode or an escalation. No second
trial, and no claim in the README, the form, the site or the video that Nod understands voice notes. D97 and D112 stand.
**Not shown.** Whether the model or the chat caused the missing calls: the chat held older answers, and the managed model, put back,
skipped the call for "What's the wifi?" in it as well (`evidence/live/20261222-model-back.json`; D123).
**Undo.** Repeat the recipe in `docs/LIVE-RUN.md` (Model trial) in a chat with no history.

## D129. No voice number is bought; the judge reserve goes back to 300 (22 December 2026)
Menindih: D95.

**Context.** D95 lowered the reserve to 200 so that one voice number (540 credits a month) could be bought. The deadline for buying,
22 December 12:00 Malaysia time, passed with no number. The wallet has since fallen from 882.70 to 788.50 credits, so buying would now
leave 248.50, under the 250 that D95 asks for (`evidence/spikes/S8-price.json` `outcome`).
**Decision.** `config/budget.json judge_reserve` 300 and `voice_number_credits_per_month` removed; the guard floor is 350 again. The
limits give the price and the balance. A test holds the reserve at 300 while the evidence says no number is bought. The voice bonus
rests on the web test call (D126), and no phone call to the manager is attempted for this entry.
**Not deployed yet.** The hosted demo still holds 200 until its next deploy, which waits for the 20-message re-run. The balance is
far above both floors, so the guard answers the same either way.
**Undo.** After a purchase: `outcome.bought` true, reserve 200 and the price back in the config, if the balance allows it.

## D130. The fifth video cut shows the voice test; it is uploaded once, after the re-run (22 December 2026)
Menindih: D120 (order of the scenes after the languages card, and its count of cut lines).

**Context.** The fourth cut only says that no phone has rung. Since D126 there is a pass on file: a decision spoken in a web test call
closed a waiting request (`evidence/voice/20261222-web-test.json`). D120 left room for that scene.
**Decision.** Two scenes, 13.5 seconds: the real call panel before and while the manager's recorded line plays, then the Kipps log
with the approval. The card says it is a web test call and a recorded test voice; the badge says a script opened the request; the
narrator says no phone has rung. The narration stays the existing recording. The manager's line is the test clip
itself, a sound of its scene and not in the narration script. The first try, which failed, stays in `docs/LIMITS.md` and in its evidence file. The cut is 3:38.2.
**Not uploaded yet.** The re-run of the 20 messages is under way. Its figures go on the card about the numbers first; then one
upload replaces the link everywhere, so the judges never meet two new links in a day.
**Undo.** Restore `video/` from commit 45dd4cb; the fourth version is still the one linked.

## D131. The latest run of the 20 messages is the one quoted, with its wrong answers (22 December 2026)
**Context.** The 20 messages were sent again on the configuration the judges get. The score is the same, 18 of 20, and all five planned
escalations were sent to the manager instead of three. The score counts function calls only: read message by message, the two replies
without a call gave wrong hotel facts, a guest who asked for a person was not handed over, and no request was decided.
**Decision.** README, form, site, deck and talk quote 22 December and say that the two replies without a call were wrong. What each guest got
back has its own file, `evidence/live/20261222-rerun20-outcomes.json`, next to the score. A test holds the public texts to the latest full run.
The form no longer says that a guest who asks for a person gets one; it lists Assign to Human Agent as part of the setup.
**Not fixed here.** A request for a person without a booking code is compared by its words alone, so an expired one from any chat blocks
the same sentence later. That is a server change with a test and a deploy of its own.
**Not shown.** The rate in a chat without older answers: none exists. The video still quotes 19 December until its next render.
**Undo.** Put back the earlier sentences; the server did not change.

## D132. A request for a person that ran out does not block the next one (22 December 2026)
**Context.** In the run of 22 December a guest asked for a person (lr-20) and was told the manager already had the request. The one on file
was from 20 December, sent without a booking code. It had run out to «a person at the desk», which still counted as open, and
without a code the comparison used the words alone, so the same sentence from any guest was a repeat.
**Decision.** A request that ran out with `stay_open_with_person` (a guest asking for a person, a safety report) no longer counts as a
repeat; a manager can still decide it. With a booking code the guest hears how the old one ended and is handed over again in the
same answer. Without a code a request for a person is compared by a salted hash of the guest's number, not by the words. While the
first one waits, the same guest's repeat is still a duplicate. Requests kept for office hours are unchanged.
**Limits.** When the agent passes neither a number nor a code, the words are all there is, so two such guests can still meet while the
first request waits. The hash is stored with the request in place of the guest's words; no number is stored in it.
**Not shown.** On WhatsApp: the fix is tested offline (`tests/unit/human-request-again.test.ts`) and waits for the next deploy.
**Undo.** Revert the commit; no stored data changes shape.

## D133. A judge is never handed to a person, and has ten real minutes to decide (22 December 2026)
**Context.** In judge mode a request for a person, or a safety word, came back with `handover: true`. The agent then assigned the chat to a
human and stopped replying, but nobody is on duty for a judge, so the next message met silence. The judge guide said no one waits in
silence. A judge's request also ran out after 30 fast-clock minutes, which is 3 real ones: too short to read the card and decide.
**Decision.** For a judge's stay `handover` is false, also after the judge takes the request over as the manager. The reply says
that a real guest would now be with a person and that the agent stays (`judge.stays_here`); a safety word gets the emergency lines
first. A sender who already has a judge's stay is known by number, so a request without a booking code belongs to that stay. The
agent's rules 6 and 7 assign the chat only when the function returned `handover: true` or the call failed. `judge.expire_real_min`
(10) sets when a judge's request runs out, counted from the time it was sent, so a restart changes nothing. The steps before it keep
the fast clock. The line with the decision link names the minutes.
**Unchanged.** A guest without a judge's stay is handed over at once, with or without a booking code. A safety request never runs out.
**Limits.** The link between a number and its stay is in memory: after a restart, a judge who gives no booking code is treated as a guest
until the next «judge mode». Hinglish has no text file and gets the English sentence; the agent puts it in the guest's words (D-N10).
**Not shown.** On WhatsApp: the rules are not pasted yet and the server waits for the next deploy. Tests: `tests/unit/judge-person.test.ts`.
**Undo.** Revert the commit and paste the earlier rules 6 and 7; no stored data changes shape.

## D134. The hotel's fixed facts stand in the agent's instructions (22 December 2026)
**Context.** In the run of 22 December the agent answered a wifi and a breakfast question without calling `answer_lookup`, and made up a
network name, a password and a place (lr-02, lr-03, `evidence/live/20261222-rerun20-outcomes.json`). The knowledge base held the right
answers, but the agent did not use them.
**Decision.** `npm run kipps:kb` writes a «Hotel facts» block between two markers in `kipps/agent.md`: check-in and checkout, every
frequent question of the property and the emergency lines. The source is the property file that `config/nod.json` names, the same one as
the knowledge base. Rule 4 still calls `answer_lookup` first; the block is a net for an answer that skips the call. It allows a hotel fact only
from that result or the block. Rule 6 takes the emergency lines from the block. A test fails when config and block differ.
**Photos.** One more rule turns a guest's photo into a request with what it shows and forbids guessing a cause, a price or a repair time;
fire, smoke or an injury goes to rule 6. It has an effect only when image understanding is switched on in the dashboard.
**Cost.** Every fact added to config lengthens the instructions. Room prices and policies stay in the knowledge base and the functions.
**Not shown.** On WhatsApp: the instructions are not pasted yet.
**Undo.** Remove the block, its markers and the sentences in rules 2, 4 and 6, and paste the earlier text; the server did not change.

## D135. One sourced figure for the problem, and the security report named without details (22 December 2026)
**Context.** The problem text had no measure of how much a problem during a stay costs a hotel. A security report went to Kipps by email on
22 December, and no public text said so. The platform also named the reason voice notes fail, which the feedback list did not hold.
**Decision.** The form and README quote J.D. Power's 2025 North America hotel study: 12% of stays had a problem, and satisfaction fell from 677 to
460 out of 1,000. The label «North America» stays next to the figure, because Nod's hotel is in India and no Indian figure was found. The source
is the press release as reprinted by Hotel Online. The form, README and judge guide say a security report was sent privately, with the date; no count, severity or
detail is written anywhere in the repository. `docs/KIPPS-FEEDBACK.md` gets row 16, so the form says 16 platform issues.
**Dropped to stay in the limits.** From the form: «up from 3 on 19 December». From the README: the split of the offline suite by language and
the 19 December score; both stay in `evidence/` and `docs/LIMITS.md`.
**Held by.** `tests/unit/form-sources.test.ts`.
**Undo.** Revert the commit; no code changed.

## D136. The rating question stands under the manager's decision (22 December 2026)
**Context.** The rating question went out only as the template `nod_csat_<lang>`. Kipps accepted those sends and Meta refused every one read
back (131042), so no guest was ever asked. The decision itself does reach the guest, in the chat, when the guest writes.
**Decision.** The first time a chat answer carries a manager's decision, one more line asks for a rating: «How did we do? Reply 1 to 5.», from
`config/lang/*.json`. All four ways back do it: `request_action`, `answer_lookup`, `check_status`, `guest_context`. The server opens the
question at that moment, so the template does not follow. `record_csat` no longer needs a request id: a bare number answers the sender's
newest question still open, asked within `csat.in_chat.open_hours` (24). With no such question the number is not a rating.
**Not asked.** After a safety report or a request for a person, after a takeover, after a request nobody decided, and in a reply that asks
the guest for a missing detail (a number there would mean something else); the template still follows in that last case.
**Limits.** When the template was accepted first, the chat asks all the same (`csat.in_chat.after_template`). Once Meta delivers, that is a
second question for some guests: set it to false then. Hinglish has no text file and gets the English line.
**Not shown.** On WhatsApp: it waits for the next deploy and paste. Tests: `tests/unit/chat-rating.test.ts`.
**Undo.** `csat.in_chat.enabled` false.

## D137. A room move without a room type means the same type, and guest_context tells the decision (22 December 2026)
**Context.** The first example on the site, «AC kharab hai, room badal do», was answered with a question about the room type (lr-04, lr-19).
On 22 December a judge-mode request was approved; the guest asked for news, the agent called `guest_context`, and the guest heard that
the request had been closed, not that it was approved.
**Decision.** A type can take a field from the guest's own stay (`fill_from_stay` in `config/escalation.json`): `room_move` takes the room type
of the booking, and its reason from the guest's words. `guest_context` returns a decision the guest has not heard as `reply`, once, and
rule 12 sends it first. With two decided requests it tells one per call, the newest first.
**The story changes with it.** Room 104 is free in the sandbox, so the broken-AC message is settled without a manager. `/stage`, `/try` and
the home page show it as «rules cover it»; the request that goes to the manager is a checkout at 15:00. The sandbox was not changed to
keep the old story. The language examples in rule 1 no longer say that a manager is being asked.
**Limits.** A guest who wants a different type must say so. The recorded video and deck keep the real chat of 19 December until they are cut again.
**Not shown.** On WhatsApp. Tests: `tests/unit/room-move-stay.test.ts`, red on the earlier code.
**Undo.** Remove `fill_from_stay` and `fill_from_text` from `room_move`, revert `src/kipps/functions/context.ts` and `data/demo.json`.

## D138. The duty manager is alerted through a Kipps workflow (22 December 2026)
**Context.** Meta refuses the card templates sent from the hotel's number (131042), so a manager learns of a request only by writing «cards».
Kipps' WhatsApp Notification step sends from Kipps' own number with Kipps' own approved template.
**Decision.** The server posts to the webhook of the workflow `nod-manager-alert` when a card is sent and at minute 5
(`config/nod.json` `kipps.alert`). A timer of its own reads the waiting requests; the event log (`alert.sent`, `alert.failed`,
`alert.skipped`) is its memory, so a restart repeats nothing. It goes to the primary manager only, and not for a judge's request. It
carries the kind of request and the agent's English line, without links or numbers, and leaves that line out when it is the guest's text word for word.
**Hours.** Kipps holds notices outside 09:00 to 20:00 India time until morning. An alert about a request that ran out at night would
be wrong by then, so none is sent outside those hours.
**Cost.** One credit a message is Kipps' documented price; `max_per_day` 30, and the budget guard stops it at the judge reserve.
**Not shown.** The message on a manager's phone. The request details travel in fields of the manager's own contact, so two requests in
the same moment could show the later one's details twice; this is not measured.
**Undo.** `kipps.alert.enabled` false.

## D139. The «cards» list can be served without links (22 December 2026)
**Context.** The server trusts the sender number the agent passes, so a list of cards with links is only as safe as the agent.
**Decision.** `manager_inbox.links` false leaves out the link and the four-digit code. It stays true until an alert is measured to carry the
link itself: before that, the list is the only way a manager gets one.
**Undo.** Set it back to true.

## D140. Kipps' AI Follow-up carries the decision to a quiet guest, and no example code stands in the instructions (22 December 2026)
**Context.** A guest hears the manager's decision only by writing again: Meta refuses the update template (131042). Kipps can let the agent
write once more in a chat that has gone quiet, and `guest_context` already returns a decision the guest has not heard (D137).
**Decision.** AI Follow-up: after 3 minutes, once, with the text in `kipps/follow-up.md`: call `guest_context`, send its `reply` when it has one,
otherwise say the request is still with the manager. Rule 13 no longer shows example codes («approve 4821»): a code in the instructions is a
code the agent could send. It says «a four-digit code», and a test ties that to `decide_reply.code_digits`.
**Limits.** One follow-up: a decision made after it is not told until the guest writes. If a follow-up claims a decision nobody made, the
switch goes off the same hour.
**Not shown.** On WhatsApp: the paste, the follow-up, the photo rule (test picture in `demo/photo/`, a drawing) and the alert wait for the
next live session.
**Undo.** Turn AI Follow-up off in the dashboard.

## D141. Temperature stays 0.7, and the Flow Agent is not used (22 December 2026)
**Context.** One session in the old WhatsApp chat compared two temperatures and tried a Kipps Flow Agent as a way to bring the manager's
decision into the chat (`evidence/live/20261222-same-chat.json`).
**Decision.** Keep 0.7: 8 of 9 messages reached the server at 0.7 and 5 of 6 at 0.2, which does not separate them. The first «judge mode»
at 0.7, answered from the chat history, is counted. Do not build on Flow Agents: the agent never started the test flow. The alert workflow
(D138) and AI Follow-up (D140) take its place.
**Form.** The Kipps answer now opens with the request that ran end to end and closes with what does not work yet. No new fact is added.
**Undo.** Set the temperature in `kipps/agent.md` and in the dashboard; the earlier form answer is in the git history.

## D142. «Take the call»: the manager answers the Kipps voice agent from the decision page (23 December 2026)
**Context.** Since D117 a spoken decision needed the Kipps dashboard, named no request, and was closed to judge mode, so a judge could
not try it. Kipps' web frame takes values in its address and the agent reads them as `{{name}}`; its code holds no secret, only the
agent's id, so anyone who reads the page's code can open the same agent.
**Decision.** `/d/<token>` has a second button that opens the frame (`src/kipps/voice-web.ts`, `components/product/voice-call.tsx`).
Pressing it writes `voice.web_started` and makes a one-time code, passed as `nod_request`. While `kipps.voice.embed.enabled` is on,
`voice_decision` accepts only that code, for `on_call_min` minutes, judge-mode requests included. The rule «exactly one request waits»
no longer applies then. The code is not the request's id, because ids are readable at `/api/board`. The decision is stored as made by
the person the link was signed for, by voice. The agent hears the desk's English line; when that line is only the guest's own sentence it
hears the kind of request and the suggestion instead, so a guest cannot speak to the agent through the request.
**Limits.** One call per request, 12 a day and 30 in all, and none below the credit floor; the counts stand in for a wallet reading.
No button without a suggestion, since the agent asks «do you approve it». The guest's number is never sent. Kipps' sample code also
marks `phone_number` as required: it is left out until a live call shows it is needed; then `{desk}` in `params` sends the hotel's own.
**Not shown.** No call from the page has run on Kipps.
Menindih: D117 (in part): its rule for a call without an id, and for judge mode.
**Undo.** `kipps.voice.embed.enabled` false: the button goes and D117 applies again.

## D143. A bare number is a rating, and a photo always carries a request type (22 December 2026)
**Context.** First session on v1.0.15 (`evidence/live/20261222-judge-minutes-attempt.json`). The guest heard «approved» with the rating
question, answered «5», and the agent thanked them without calling `record_csat`. A photo reached `request_action` with a type the server
does not know (400) and an ask that did not say what the photo shows. AI Follow-up sent nothing in three silences.
**Decision.** The rating becomes rule 14, in the form of rules 9, 11 and 13 («first and only action»), and leaves the notes at the end of the
instructions, where it was missed. The photo rule names the type: the guest's words decide; a fault without words is a
`complaint_compensation` that asks for a repair, which no rule settles alone, so a photo never changes a booking by itself. A photo the
agent cannot read opens nothing: it asks for words. The server keeps refusing an unknown type.
**AI Follow-up.** The setting stays on, because it claimed nothing false, and gets one more silence after being saved again. If that is
quiet too, the public texts keep saying that the guest hears the decision when they next write.
**Not shown.** Neither rule has run on WhatsApp yet.
**Undo.** The earlier text is in the git history; paste it again.

## D144. Unanswered judge-mode runs leave the lanes, and the site is read on a phone (23 December 2026)
**Context.** On 22 December at 23:45 UTC the live desk listed twelve decided requests, six of them test runs nobody answered, and three
«waiting» ones whose follow-up had already ended. A visitor could not tell the desk's work from its rehearsals. On a phone, Play on
`/stage` changed screens below the fold, the hero stopped before the guest's answer, and the stamp's red letters measured 3.6:1.
**Decision.** `config/nod.json board.judge_unanswered_after_min` (30): a judge-mode request that ended with no answer joins «Earlier test
runs» that many minutes later. The group is now a section of its own under both lanes, and the line under its title keeps the total and
the number nobody answered in view. A guest's own unanswered request never moves: somebody still owes that guest an answer. Nothing is
deleted and every figure above still counts them.
On a phone: the Kipps parts are cards (outlined when they run for real, filled when tested, mock or replay), Play scrolls to the caption
and both phones, the hero ends on the guest's answer without moving the button, and the accent stamp is solid red with dark letters.
The demo video plays on the page from the no-cookie player; YouTube is asked for nothing before the tap.
**Not chosen.** Hiding every unanswered request, or leaving test runs out of the figures: both would flatter the desk.
**Undo.** `judge_unanswered_after_min: null` puts them back in the lanes.

## D145. Results first, limits in one place (23 December 2026)
**Context.** The README's two main tables mixed what works with what failed, so a judge with two minutes met «false approval» and
«refused» before the result. The judge guide said managers never leave WhatsApp, but they decide on a web page, and it counted six
custom fields where config has seven.
**Decision.** A table row gives the state and links to the README's Limits section, which now holds every failure that left a row:
the false approvals, the refused deliveries, the rating that was not saved, the untried reply decision, the flow that has not run.
`docs/LIMITS.md` opens with an overview: what was shown on the real account, then each limit with its meaning and what lifts it.
The judge guide gets the WhatsApp steps, each with what it gave in our own session.
**Held by a test.** `tests/unit/results-first.test.ts` keeps failures out of the tables and in the section, and ties the field count to
config. The README's note on `guest_context` reading the contact left for length; `docs/LIMITS.md` has it.
**Undo.** Revert the commit; no server code changed.

## D146. A second model trial, on a Gemini model that Kipps runs itself (23 December 2026)
Menindih: D128 («No second trial»), D125 (the two Flash-Lite models only).

**Context.** D125 and D128 were about an own key: the free tier allowed too few requests on the Flash models, so only Flash-Lite was
tried, and it called no function for the five typed messages. On 22 December the agent's model list was read through the Kipps API:
`gemini-3.7-flash` needs no own key and is not marked premium. The key and its daily limit were the reasons to leave it out, and
neither applies to a model Kipps runs.
**Decision.** One more trial, by the same recipe (`docs/LIVE-RUN.md`, Model trial): the Hindi voice note, then the same five typed
messages, and back to GPT 4.1 in the same session unless all six hold. The sheet now says who holds the key; the daily limit counts
only for an own key. The note is judged more strictly than before: a transcript is reported but no longer enough, the request it
opened must carry the hour that was only spoken.
**Not shown.** Any result: the trial has not run. D97, D112 and D128 stand until a kept trial is recorded, and no public text changes.
**Undo.** Choose openai GPT 4.1 on the agent page; the server reads neither the script nor the `model_trial` block.

## D147. The last run counts what the guest got back, from the server's rows (23 December 2026)

**Context.** The run of 22 December was scored on function calls; what the guest was told sat in a hand-written file, and all six requests ran
out because nobody pressed Approve in time. Tamil was tested offline only.
**Decision.** `npm run live:outcomes` counts it. Every request is decided within 5 minutes and asked about once. "Decided" needs a
person's outcome in the database; "told" needs the server's answer with that decision and the tester's note that the chat said it. The
tester's sheet holds times and reply kinds only, unknown fields are refused, and a file is never overwritten. Four lines, three of them
Tamil, follow the 20 messages on a new sandbox stay; they have their own file and stay outside the score of 20.
**Also.** `live-latest-run.test.ts` no longer assumes that a wrong fact means a missing call: an agent can call the right function and
still say something wrong. Such a reply must still be said in public.
**Not shown.** Any result: the run has not been made. The public texts keep the figures of 22 December.
**Undo.** Revert the commit; the server does not read this code.

## D148. The live agent stays on Gemini 3.7 Flash (23 December 2026)
Menindih: D97 (voice notes stay out), D112, D128 (the agent stays on GPT 4.1).

**Context.** The trial of D146 ran on 23 December, 00:46-00:55 UTC. The Hindi clip opened a late-checkout request for 16:00, and all
five typed messages called the expected function, in a chat with older answers in its history. `npm run model:trial`, run again on a
separate copy of the server's database, gives the same verdict: keep (`evidence/live/voice-note-20261223-understood.json`). GPT 4.1 missed the same clip
three times, and on 22 December it answered 2 of 20 messages without calling the server.
**Decision.** Keep it. README, form and limits say that one Hindi voice note was understood, with its date, and no more than that:
nothing says Nod handles voice notes in general. No own key is added, so that part of D97 stands.
**Read by whom.** The model left on the agent is the tester's reading of the dashboard after a reload; the Kipps key lists the agent
by name only. The change itself shows in the result: the clip that failed three times was understood.
**Risk.** The model's limits under Kipps' own key are not published to us. If the agent starts to answer with errors, choose openai
GPT 4.1 on the agent page; voice notes stop, everything else goes on.
**Not shown.** The 20 messages, and a decision told to the guest, on this model. The next live run measures both.
**Undo.** Choose openai GPT 4.1 on the agent page and revert this commit; the server does not know which model runs.

## D149. The sixth video cut drops what is stale, and waits for today's evidence before its one upload (23 December 2026)
Menindih: D130 (order of the scenes, and the wait for the re-run only).

**Context.** The fifth cut opened on a request the agent had answered with a question back, quoted «three of the five planned escalations» from
19 December, showed a Kipps flow picture that says it cannot start, and showed the platform's default first line in the call log.
Live sessions later today may show the manager's alert, a call from the decision page and a new run of the 20 messages.
**Decision.** A complete cut now, 3:08.8, so that a video is ready whatever those sessions give. It opens on the late checkout, the request it then
follows. The numbers card quotes the re-run of 22 December with its misses: none of its escalations was decided, two answers held a wrong
fact, two asked back, one guest was not handed over. The flow, the templates list and the contact read-back («has been closed») are left
out. The call log starts at the manager's line; that first line is still told in `kipps/voice-agent.md` and in `docs/LIMITS.md`. The
question for a rating is shown on a real chat; its answer was not saved in that session, so the chat stops before it.
**Narration.** The same recording, no new line. «eighteen of twenty» is spoken: a test fails when a newer run scores differently, and the
line then goes out with its card.
**Not uploaded.** One upload, after the sessions. A scene changes only with its evidence file; without any, this cut goes up as it is.
**Undo.** Restore `video/` from the commit before this one; the fourth version is still the one linked.

## D150. A call from the decision page is read back from the server's rows, and the voice agent has one place for its id (23 December 2026)
**Context.** «Take the call» (D142) goes live with the next release and gets a few calls. The reader of D117 needs the voice step of the
ladder, which a judge's request never reaches. The voice agent's text also said two things: early on, that a browser call has no escalation
id; at its end, that `nod_request` is that id. An agent that followed the first line would record nothing.
**Decision.** The id is named once, at the top, and the page's value comes first. `npm run voice:page` reads a call back: its start, the
function call, the decision and the server's answer to the guest are rows; the tester adds the transcript, the end, the HTTP status the
frame got, and whether the chat gave the decision. A pass needs the decision during the call and the guest's room in the agent's first
line. Only a pass is called `browser-call`; a failed call is `page-call-attempt`, so no public text can cite it as proof.
**Measured without a call.** Kipps' frame page sends no header against embedding, and its code posts every value of the address to
`/speech/web-call/`. It does not itself check `phone_number`; whether Kipps' server does is seen on the first call.
**Not shown.** Any call from the page, and this text on Kipps.
**Undo.** Revert the commit and paste the earlier text; the server reads none of this.

## D151. Repository topics are chosen by hand, and the wallet record keeps up with the live evidence (23 December 2026)
**Context.** The topics on GitHub were cut from the description word by word («built», «desk», «front», «small»): nobody searches for
those. The last wallet reading in `evidence/credits.json` was 755.20, while four sessions after it had read 729.29 to 680.92.
**Decision.** `kit.config.json` `topics` holds ten topics; nine name what Nod is or is made with and are used by other repositories,
`kipps-ai` names the platform. The file proposes them, setting them on GitHub is a separate step. The four readings are added. A test
fails when live evidence is newer than the last reading, or when a balance rises: nobody tops up (D-N05).
**Not shown.** The topics on GitHub: still the old ones when this was written.
**Undo.** Revert the commit; nothing at run time reads either value.

## D152. A request without a type is a question to the guest, and a notice to the guest is ready but off (23 December 2026)
**Context.** On 22 December a guest's photo reached `request_action` without a request type the server knows. It answered HTTP 400, which
helps no guest. The same evening a quiet guest was not told a decision: Kipps' AI Follow-up sent nothing in three silences, and Meta does
not deliver the hotel's own templates.
**Decision, type.** No type, or an unknown one, is `needs_info` with HTTP 200 and one question from `config/lang` (`hint.ask_what`), in the
guest's language. Nothing is opened, no judge stay starts, a decision not yet told waits for the next real request, and the call counts
against the hourly limits. The log (`desk.no_type`) keeps the word that was passed only when it looks like a type name. A body that is
not an object, an unknown function and a wrong secret are errors as before.
**Decision, notice.** `kipps.guest_notice` can ask a second workflow to write to the guest once a manager has decided, once per request, within
hours and a daily limit; a judge's request is left out unless `include_judge` is true. It shares `src/kipps/webhook.ts` with the manager's
alert. When Kipps accepts the call the template is not sent too, so a guest does not get two messages; otherwise the template is tried as
before. An accepted call proves nothing: the decision is still told when the guest next writes, and no failure touches it.
**Why off.** Kipps' notification step writes to a fixed list of numbers, not to the contact, so a test with a listed number would not show
that a guest was told. It goes on only with a WhatsApp template step whose message was seen delivered.
**Not shown.** Either part on WhatsApp. The agent's text and function list are unchanged.
**Undo.** Revert the commit; for the notice alone, `kipps.guest_notice.enabled` false.

## D153. «any» is no room type, and the manager's list starts with who is waiting now (23 December 2026)
**Context.** The first minutes of a judge were repeated on WhatsApp after D143, on the agent's new model. The approval was told, the «5»
was saved on the Kipps contact and the photo became a request. Two things went wrong on the server. The first example message, a room
move with no type named, came with `desired_room_type` «any»: the rule compared it with the guest's own type and sent it to the manager,
with a room of that type free. And «cards» listed the five oldest requests, all run out, four of them from judge mode; the guest who was
waiting was not among them.
**Decision, room type.** `config/escalation.json` `room_move.unnamed` lists the words that name nothing. They are read as an empty field,
so `fill_from_stay` fills in the guest's own type. A type the guest did name still goes to the manager, and so does a word not on the list.
**Decision, list.** Requests still on the clock come first, then those that ran out and stay open, oldest first in both. A judge's
unanswered request leaves the list after `board.judge_unanswered_after_min`, the minutes after which the board moves it; its signed
link keeps its own time. A guest's own request never leaves the list by age.
**Measured, not solved.** The alert workflow (D138) was called twice, accepted twice and started by Kipps for neither. The AI Follow-up
(D140) stayed silent a fourth time. Both stay on: they cost nothing while nothing is sent, and no text says they work.
**Not shown.** Either fix on WhatsApp.
**Undo.** Revert the commit.

## D154. The video opens on the session of 23 December, and its pictures of the site are v1.0.16 (23 December 2026)
Menindih: D149 (the opening scenes and the length only).

**Context.** The sixth cut told one late checkout with the chat of 21 December and stopped before the rating, which was not saved in the
session it showed. On 23 December the same story ran on the live agent with the rating saved. The site also changed in 1.0.16: another
opening story, a solid stamp, and a board that starts with who is waiting.
**Decision.** The question, the decision page, the approval and the answer are now the chat of 23 December. The numbers card quotes that
session: five agent calls, approved 55 s after the ask, a rating of 5 on the contact. No capture of the contact was made that day, so the
one beside the card stays that of 21 December, with its date and «before any rating» under it. Every picture of the site, the four README
screenshots and the thumbnail were taken again from the hosted v1.0.16.
**Narration.** The same recording. «Keeping the room until two is outside the hotel's rules» is cut, as the guest now asks for 15:00, and
so is «On the demo site, one tap approves it», as the tap on screen was on the live request.
**Not told in the film.** In that session the agent also asked for a room move that went to the manager by mistake (D153). The evidence
file and `docs/LIMITS.md` say it.
**Tests.** The card is tied to the evidence file, and the date on each chat to the date of its crops.
**Not uploaded.** One upload, after the sessions still to come today.
**Undo.** Restore `video/`, `docs/images/` and the two tests from the commit before this one.

## D155. The public texts cite the call from the decision page, and the alert workflow stays a limit (23 December 2026)
Menindih: D117 (which voice evidence the texts cite only).

**Context.** On 23 December a judge-mode guest asked for a 15:00 checkout on WhatsApp, and «Take the call» on the decision page opened the
Kipps voice agent. It named the room and the request, a recorded «approve» closed it 25 seconds into the call, and the guest was told in
the chat (`evidence/voice/20261223-browser-call.json`). The same session repeated the two fixes of D153.
**Decision, voice.** The call shows what the web test call of 22 December could not: a request from WhatsApp, read out, and a guest who was
told. The README, limits, judge guide, site and slides now cite it. The older call stays in the limits with its failed first try. The
button stays on, within its limits of one call per request, 12 a day and 30 in all. No text says that a phone rang or that a person spoke.
**Decision, alert.** The alert workflow (D138) was paused and resumed; its three waiting leads did not start. No new alert was sent after
that. It stays on, because it costs nothing while nothing is sent, and the README and limits keep saying that it did not arrive.
**Tests.** Once a call from the decision page is on file, the public texts must cite the newest one, say it ran in the browser and that no
phone rang; the numbers in the limits and on the slide come from the file.
**Undo.** Revert the commit; `kipps.voice.embed.enabled` false takes the button away.

## D156. The public texts quote the 20 messages of 23 December, and a replaced stay code still finds its request (23 December 2026)
Menindih: D131 (which run the texts quote only).

**Context.** The 20 messages and three Tamil ones were sent on v1.0.16 and Gemini 3.7 Flash: 19 of 20 right calls, five of five planned
escalations decided within 5 minutes, three of three in Tamil (`evidence/live/20261223-rerun20.json`, `evidence/live/20261223-rerun20-outcomes.json`, `evidence/live/20261223-tamil.json`).
**Decision, texts.** README, form, limits, site, slides and talk quote this run, with its one miss, and keep the two wrong answers of
22 December, named as another model's. «Decided within 5 minutes» means us as the manager, opening each link as it came.
**Decision, reader.** The outcome reader first lost lr-06: the agent had passed the code of an older judge stay, the call is logged with that
code, and the request belongs to the current stay. The reader now also takes the stay the server's own `desk.judge_stay_replaced` event
names in the same window. A request of any other booking is still somebody else's.
**Video.** The seventh cut still shows the run of 22 December, with its date. Its test now follows the run the card names, because the
spoken figure is a recording; the next cut carries the new run.
**Found, not fixed here.** Two choices on the decision page: a full refund when the agent passed the amount 0, and a late checkout with no hour.
**Undo.** Revert the commit.

## D157. The decision page lists only the answers it can carry out (23 December 2026)

**Context.** In the WhatsApp run of 23 December the manager met two choices that could not work
(`evidence/live/20261223-rerun20-outcomes.json`, lr-07 and lr-09). The guest of lr-07 asked for the last night's money without naming a sum,
the agent passed the amount 0, and «a full refund» was refused by the payment port. The complaint of lr-09 listed «checkout moved to , free
of charge»: a complaint carries no hour.
**Decision.** `offer_needs` in `config/escalation.json` names the request field an offer reads. An offer whose field is empty, 0 or not a
time is not listed on the page, not accepted by a link, a reply or a call, and not named to the agent. A refund with no usable amount gets
one offer instead, `refund_one_night`: the night rate of the guest's room, and the label says so. A complaint offers the 13:00 checkout,
whose hour is part of the offer. A fixed hour is left out when the guest already leaves at that time or later.
**Not chosen.** Asking the guest for the sum: most do not know it, and the manager can decide without it. Filling the amount in silently:
the manager would approve a «full refund» of a sum nobody named.
**Undo.** Revert the commit; an empty `offer_needs` lists every offer of the type again.

## D158. The eighth video cut plays the call from the decision page, and is the one to upload (23 December 2026)
Menindih: D130 and D149 (the voice scenes, the language scene and the numbers card only).

**Context.** The seventh cut still showed the web test call of 22 December, opened by a script, the language chats of 19 December and the 18 of
20 of 22 December. The sessions of 23 December gave better proof of all three.
**Decision, voice.** The scene plays the browser call itself: the Kipps voice agent's own words from the tester's recording, on the page it was
started from, then the guest being told in the chat. The recording holds the agent only, so the manager's line is put back from the clip
that was that call's microphone. Silences between lines are cut short. The card says both, and the narrator still says no phone has rung.
**Decision, numbers.** The recorded narration has no «nineteen». The words «eighteen of twenty» are cut off the line and the card alone gives 19 / 20,
with its one miss; a test ties it to the newest run. The limits card adds that the alert to the manager did not arrive.
**Narration.** The same recording, no new line. The pictures of the site stay v1.0.16.
**Not told in the film.** In one of the five planned requests the guest asked before the decision and did not hear it afterwards
(`evidence/live/20261223-rerun20-outcomes.json`, lr-07).
**Undo.** Restore `video/`, `scripts/video-test-line.py` and the two tests from the commit before this one.

## D159. The README, form and site link the eighth cut (23 December 2026)
Menindih: D122.

**Context.** The eighth cut (3:18.6, D158) is uploaded unlisted at https://youtu.be/k-1_duaHwZA (oEmbed 200). The README header, its
thumbnail link, the form table and `kit.config.json` still pointed at the fourth cut, which quotes older runs.
**Decision.** All four link the eighth cut and the README label says 3 min 19 s. The fourth cut stays unlisted and is linked from
nowhere. The site reads the link from `kit.config.json`, so the live page changes with the next deploy, not with this commit.
**Undo.** Put https://youtu.be/VI-k20uzGm8 and «3 min 28 s» back in those four places.

## D160. The form's Kipps answer describes the call and the rating a judge can try (23 December 2026)

**Context.** The answer still told the story of the web test call of 22 December and of a rating question sent ten minutes after close, which
Meta refuses. Two readings of 23 December show better: the call from the decision page (`evidence/voice/20261223-browser-call.json`) and
the rating asked with the decision and saved on the Kipps contact (`evidence/live/20261223-judge-first-minutes.json`).
**Decision.** Both sentences are replaced and each has its file in the table under the answer. The step at 15 minutes keeps «the request
waits for a Kipps Voice Agent»: no phone is called, so «takes over» would say too much. Five other phrases are a word shorter,
so the answer stays at 425 words, 450 with the sentence that carries the bot number.
**Kept as they were.** The guest still had to write again to hear the decision, and the alert to the manager did not arrive, so those two
sentences do not change. The follow-up row in the README stays «Offline».
**Undo.** Revert the commit and run `npm run submission:snapshot`.

## D161. The manager's alert ran hours late and failed; 1.0.17 is the last release before the deadline (23 December 2026)

**Context.** LIMITS said that Kipps had not started the alert workflow. A last read of its three leads at 10:53 UTC shows that it did: at 06:43,
06:45 and 08:53 UTC, between three and ten hours after its call, and each failed at the WhatsApp Notification step. Kipps gives no error text.
Its own check of the graph, read back from the campaign, says it can start and lists no issue.
**Decision.** The reading is added to `evidence/live/20261223-alert-no-arrival.json` and LIMITS says what happened. No new alert is sent and the
graph is not changed: no arrival has been seen, so the README line stays as it is and the feature stays a limit.
**Release.** 1.0.17 carries D155 to D160 to the hosted demo: the eighth video, the numbers of 23 December, and decision choices that can be
carried out (D157). v1.0.16 is held for rollback.
**Wording.** D-N08 describes the later multi-property database in plain words, because no code for it exists here.
**Undo.** `bash deploy/deploy.sh --rollback` for the site; revert the commit for the texts.

## D162. The README gives the bot's WhatsApp number (23 December 2026)

**Context.** The repository became public on 23 December at 15:38 UTC. A judge who starts from the README could reach the replay and
`/try`, but not the live agent: the number was only in the entry form.
**Decision.** Step 3 of the README's quick start links the number of Nod Desk, with «judge mode» typed in. The README is the only
tracked file that carries it. The number was read back from the Kipps agent first. Guest and manager numbers stay out of git (D-N11).
**Cost.** Anyone can now write to the agent and use Kipps credits.
**Repository link.** `kit.config.json` `repo` and the form draft now name the public address, so the submission snapshot has no gap. The
hosted demo still runs 1.0.17 without that footer link: no release is made for it in the last hours before the deadline.
**Undo.** Revert the commit. The number stays in the public history, so hiding it again would need a new number.
