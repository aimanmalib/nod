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
of the product are in `docs/decisions/` (D-N01 to D-N15).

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
