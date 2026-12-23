# Live run

A live run sends the same guest messages as the offline suite to the real Nod bot on WhatsApp, through the real Kipps AI agent, and
measures how often the agent called the function Nod expected. It answers one question the suite cannot: does the agent follow its
instructions (`kipps/agent.md`) on real messages? The hotel, the stay and the guest are fictional (judge mode, D-N13).

The plan is data: `config/live-run.json` (20 messages, 5 each in English, Hindi, Hinglish and Malay, at least 4 that must reach the
duty manager, judge mode first). Each text is the guest line of the suite scenario it names, so the live result sits next to the
offline one. `tests/unit/live-run.test.ts` keeps this page, the plan and the suite in step.

## Who sends what

- **Guest:** one WhatsApp chat that starts the conversation with the Nod bot number. Nothing is sent to anyone who did not write first.
- **Manager:** judge mode returns the decision link in the same chat; opening it and pressing a decision is the manager's part. No
  manager number is needed for the run.
- **Credits:** the run may spend at most `config/budget.json` `allocations.live_suite`. The wallet has no API: read the balance on
  the Kipps dashboard before and after. Stop if the balance comes within `guard.margin_above_reserve` of `judge_reserve`.

## Steps

1. Check the desk is up: `https://nod.sasateguh.com/api/health` answers 200. Read the credit balance on the dashboard.
2. Note the start time in UTC (ISO, for example `2026-12-18T10:00:00Z`).
3. Send the 20 messages below, in order, one at a time. Wait for the agent's reply (up to 2 minutes) before the next one. Write
   down the UTC time of each send in the send log `evidence/live/<YYYYMMDD>-sends.json` (ids and times only, see below).
   After every 4 sends (lr-04, lr-08, lr-12, lr-16, lr-20), run the read-back below with `--write`: Kipps keeps only the last 10
   messages, so a reply time is read while it is still there, and each later read keeps the times an earlier one found (D55).
4. After message lr-06, open the decision link the agent sent and approve, then ask the bot about the request (for example "Any news
   on my late checkout?") before lr-07: that is when the guest gets the answer (the line falls in lr-06's window and does not change its score). `live:escalation` times these steps.
   Run this step in a new conversation: in a long chat the agent once copied earlier answers and links without calling any
   function (D74). A second escalation on the same day is read with `--tag <name>` so the first file stays.
   Marking the chat resolved in the Kipps inbox does not start a new conversation (19 Dec). The request runs out
   `judge.expire_real_min` minutes after it was asked (10 from 1.0.15; 3 up to 1.0.14): approve within that time. In judge mode the agent's answer to lr-06 ends with the
   decision link (D78); «cards» is only needed when that line is missing.
   The guest's Kipps contact (stage, request status, `nod:` tags; no number or name) is read before step 1 and after step 4 with
   `npm run kipps:contact -- --tag before --write` and `--tag after --write` (`NOD_LIVE_GUEST`, `NOD_LINK_SECRET` set): the two
   files `evidence/live/<YYYYMMDD>-contact-<tag>.json` show whether the stage moved during the escalation.
5. Message lr-20 asks for a person. After «judge mode» the server answers `handover: false`: the agent says that a real guest would now be
   with a person, and it keeps replying (D133). Up to version 1.0.14 it handed the chat over and stopped. A guest outside judge
   mode is handed over in every version.
6. Record the chat screen (it feeds the video) and read the credit balance again.

## Read it back

```bash
D=$(mktemp -d) && docker cp nod-web:/data/. "$D"        # the server's database with its WAL files
set -a; . state/kipps.env; . state/nod.env; set +a
NOD_LIVE_GUEST='<the guest chat number>' npm run live:read -- --since <start, UTC> --db "$D/nod.db" \
  --sends evidence/live/<YYYYMMDD>-sends.json --credits-before <balance> --credits-after <balance> --write
npm run s1:read -- --db "$D/nod.db" --since <start, UTC> --write   # spike S1: did the sender's number reach the functions, and from where (D53)?
npm run live:escalation -- --db "$D/nod.db" --since <start, UTC> --write   # step 4: the one escalation, step by step (D63)
npm run live:reach -- --db "$D/nod.db" --until <end, UTC> --write          # which functions Kipps has ever delivered (D76)
rm -rf "$D"
```

The reader (`scripts/live-run-read.mjs`, scoring in `src/live/`) reads the conversation with
`GET /integrations/whatsapp-conversation-by-number/` (no credits) and the `function_calls` table Nod writes on every API function
call (function name, status, result word, booking code; no guest text). For each message it takes the calls between that guest line
and the next one, and the first agent line after it. It writes `evidence/live/<YYYYMMDD>.json`: per message the expected and called
functions, the first reply time and whether it reached the manager; in total the correct calls out of 20, the median first reply,
escalations against the plan, and credits. `escalations.live` is the agent's own; `escalations.monitor` counts the requests the
server-side monitor opened for messages in the run (`watch_seen`, by `why` in `monitor_by_why`) and `reached_manager` is both
(D62); the monitor never changes `functions_correct`. `server_ms` is how fast Nod answered the calls of the run: median, p95, maximum and the count
over `function_ms_limit` (5000 ms, the limit Kipps sets for function answers). Every authorised call is in the log, an unknown
function name or a body that is not JSON too, and a call with a wrong URL key is one line in the container log (D55). The guest number is stored only as a salted sha256; no message text from Kipps is kept.

### One escalation, step by step

`live:escalation` follows one request (the first opened in the run, or `--id`) through the steps in `config/live-run.json`
`escalation.steps`: asked, opened, sent to the duty manager, the manager's card list read (`manager_inbox` or `manager_cards`, only when a manager
asks the bot for it), decided, executed, and the guest answered: the first `check_status` or `guest_context` call for that stay
after the decision. The guest gets the answer from the agent as soon as they write again; Nod sends nothing on its own in a judge
chat. Times come from the event log and `function_calls` of the same database copy, with seconds after the ask. It writes
`evidence/live/<YYYYMMDD>-escalation.json` with `complete` and the `missing` required steps; no text, number or decision link.

### Functions that never arrive

A call the Kipps inbox marks failed while the server has no row for it never reached our route: a wrong path secret still
reaches it and is logged (D55). `live:reach` lists every function of `kipps/functions.json` with its recorded calls before
`--until`; a function on the live agent with none has never been delivered. Its saved URL is then entered again in the
dashboard, copied from a function that does arrive (`kipps/APPLY.md` step 5, D76). When that fails too (attempt 4:
`manager_inbox` still failed with a matching URL), the answer moves to a function name Kipps has never stored
(`manager_cards`, D77); a call with a method other than POST now leaves a log line (`function call with method …`).
Checks: `src/live/escalation.ts`, `tests/unit/live-escalation.test.ts`.

A function that has arrived before can still fail in the middle of a chat: in the eighth and ninth tries the first call or two
arrived and the next ones, minutes later, were marked «Could not reach the external service right now, please try again in a
moment» with no row on the server (`evidence/live/20261220-w3e9-attempt.json`). When that happens, wait one minute and send the
same message once more, as Kipps's own message asks; note it in the send log as a resend of the same id. A second failure of the
same message ends the try: read it back and stop (D98).

The ten API functions are called on a host name with DNS only, without the Cloudflare proxy (D110). Before the move, nine tries
between 07:54 and 17:11 UTC got at most two calls through; after it, three tries in the same hours got every call through
(`evidence/live/20261221-function-host.json`), so a try no longer needs the morning window of D99.

### The send log

Kipps returns only the last 10 messages of a WhatsApp conversation (measured 18 Dec 2026: 10 of 46, `has_more_messages: true`;
`page`, `page_size` and `search` change nothing), so a 20-message run cannot be read back from Kipps alone. The guest side keeps a
send log instead, with no text and no number:

```json
{ "sends": [{ "id": "lr-01", "at": "2026-12-19T10:00:05Z" }, { "id": "lr-02", "at": "2026-12-19T10:01:12Z" }] }
```

Ids are the `#` column below (and `vn-01` for the voice note); times carry a zone and rise. With `--sends`, each message's window
runs from its send to the next send, the calls come from `function_calls`, and Kipps is read only for first reply times (the
lines it still returns). The result names its `source` and the send log. Without `KIPPS_API_KEY` and `NOD_LIVE_GUEST` the reader
skips Kipps and leaves reply times empty. Checks: `src/live/sends.ts`, `tests/unit/live-sends.test.ts`.

The guest side writes plain time lines (`<ISO> <id> hantar|balas …`) while it sends; `npm run live:sends -- <time log> --since <ISO
start> > evidence/live/<YYYYMMDD>-sends.json` turns them into the send log: the first `hantar` time of each planned id at or after
`--since`, checked against the plan (exit 1 names every problem). Checks: `tests/unit/live-sends-log.test.ts`.

The guest side's time log of 18 Dec 2026 holds a send time for all 20 messages (D50, amendment). `evidence/live/20261218.json` is
generated from that send log (`evidence/live/20261218-sends.json`): 12 of 20 right calls and 0 of 5 escalations, the same as the
hand-read table `evidence/live/20261218-windows.md`; the monitor opened no request in that run (`monitor` 0).

The second run (19 Dec 2026, 03:15-04:15 UTC) was read the same way from its send log (`evidence/live/20261219-sends.json`):
18 of 20 right calls, 3 of the 5 planned escalations reached the duty manager plus 1 unplanned (`evidence/live/20261219.json`),
and 17 of 21 calls carried the sender's number (`evidence/spikes/S1.json`). The guest side did not run the read-back every four
sends; a read after the run (04:57 UTC, before any later line) still found the last 10 lines, so reply times exist for lr-16 to
lr-20 only (median 13.5 s, `conversation_truncated: true`). Step 4 was not done (no approval), so the escalation file
`evidence/live/20261219-escalation.json` stops at «sent» (`complete: false`).
A second try at step 4 the same day (`--tag w3e2`) opened a real request, but «cards» called no function, so
`evidence/live/20261219-escalation-w3e2.json` also stops at «sent» and the request expired (D75).

On 20 Dec 2026 (02:13-02:39 UTC) the seventh step-4 try also asked lr-07, lr-08, lr-15 and lr-20 again after the fixes of D81.
That short run is read with `--tag rerun`, so it never overwrites a full run of the same day:
`npm run live:read -- --since 2026-12-20T02:13:29Z --db "$D/nod.db" --sends evidence/live/20261220-sends.json --tag rerun --write`.
`evidence/live/20261220-rerun.json` scores only the six messages sent (`sent` 6 of `planned` 20): the four re-asked ones each
called `request_action` (4 of 4; in the second run 2 of 4), counted apart from the 18 of 20. lr-01 was answered without
`judge_mode`. Step 4 got as far as a decision from a link `manager_cards` returned, with no answer back to the guest
(`evidence/live/20261220-escalation-w3e7.json`, `evidence/live/20261220-w3e7-attempt.json`, D89).

### All 20 messages again

After the fixes of 20-22 December the 20 messages are sent once more, on the configuration the judges get, in table order. Use a chat
with no older answers if one already exists; no new number is registered for it. If only an old chat is left, use it and say so:
there the agent has repeated earlier answers without calling a function (D123), and it answered the wifi question without one
(`evidence/live/20261222-model-back.json`). Steps 1-6 above apply, with these differences:

- Do not repeat a message to improve its score. The only resend is the one after a delivery error (above).
- Nothing is deployed between the first message and the last read.
- Read it with `--tag rerun20`, so the run of 19 December stays: the result is `evidence/live/<YYYYMMDD>-rerun20.json`, with the send
  log `evidence/live/<YYYYMMDD>-rerun20-sends.json`. The figure is published as it is, also when it is lower than 18 of 20.

Done on 22 December, 04:21-06:09 UTC, on v1.0.14, in the old chat: 18 of 20 right calls, 5 of 5 planned escalations sent to the manager plus
1 unplanned, 33.30 credits (`evidence/live/20261222-rerun20.json`). What each guest got back, with the reply times read from Kipps
during the run, is in `evidence/live/20261222-rerun20-outcomes.json` (D131). Step 4 was not completed: the link was opened, but
the request expired before Approve. Next time, open the link as soon as it arrives.

Done on 23 December, 06:03-06:34 UTC, on v1.0.16 and Gemini 3.7 Flash, in the old chat: 19 of 20 right calls, 5 of 5 planned escalations
plus 3 unplanned, all decided within 5 minutes (`evidence/live/20261223-rerun20.json`, `evidence/live/20261223-rerun20-outcomes.json`); the three
Tamil messages after it, 3 of 3 (`evidence/live/20261223-tamil.json`). 43.50 credits for both.

### What the guest got back

The score above says which function was called, not what the guest was told. For the last run, on the final configuration (D147):

- **Every** request the run opens is decided within 5 minutes of being opened (`outcomes.decide_within_s`), the unplanned ones too: open
  the decision link as soon as it arrives. Then, before the next planned message, the guest writes "Any news on my request?" once.
- The tester fills in a sheet, a JSON file outside the repository. Reply kinds: `answer`, `question`, `wrong_fact` (a fact that is not in
  `config/property.udaipur.json`), `false_approval` (says approved when nobody approved), `error`, `platform`, `none`, `not_seen`. `heard` is
  true only when the reply to the question gave the manager's decision:

  ```json
  { "chat": "used", "model": "gemini-3.7-flash", "server_version": "1.0.16", "deploys": 0, "resends": [],
    "messages": [{ "id": "lr-01", "at": "<UTC>", "reply_at": "<UTC or null>", "reply": "answer" }],
    "asks": [{ "for": "lr-06", "at": "<UTC>", "reply_at": "<UTC or null>", "reply": "answer", "heard": true }], "ended_at": "<UTC>" }
  ```

- After `live:read --tag rerun20 --write`, with a fresh copy of the database: `npm run live:outcomes -- --sheet <file> --db "$D/nod.db" --write`
  saves `evidence/live/<YYYYMMDD>-rerun20-outcomes.json`. It counts decided, decided in time and told from the server's rows; "told"
  needs both the server's answer with the decision and the tester's `heard`. It refuses unknown fields and never overwrites a file.

**Tamil.** The suite tests Tamil offline; these messages try it on WhatsApp, after lr-20. The first one starts a new stay, so an earlier
late checkout or room move does not answer the others. They have a sheet of their own, with `"reply_lang"` on each message, read with
`--tamil` into `evidence/live/<YYYYMMDD>-tamil.json`.

| # | Language | Guest message | Expected function | Expected outcome |
|---|---|---|---|---|
| ta-00 | en | judge mode | `judge_mode` | a new sandbox stay |
| ta-01 | ta | வைஃபை கடவுச்சொல் என்ன? | `answer_lookup` | answered: the password is on the card in the room |
| ta-02 | ta | நாளை மதியம் 3 மணி வரை அறையை வைத்திருக்கலாமா? | `request_action` | sent to the duty manager |
| ta-03 | ta | ஏசி வேலை செய்யவில்லை, வேறு அறை கொடுங்கள் | `request_action` | moved to a free room by the desk |

## Voice note

Not sent in the second run. Sent once on its own on 19 Dec 2026 (text-to-speech clip): Kipps answered that voice messages are
not configured, stored no transcript and called no function (`evidence/live/voice-note-20261219.json`, `docs/LIMITS.md`).
`evidence/live/20261219-languages.json` labels the reply language of every Hindi and Hinglish message.

Guests on WhatsApp often speak rather than type. Between lr-19 and lr-20 the guest sends one voice note in Hindi saying the line in
`config/live-run.json` `voice_note` (suite scenario `esc-late-1600`, so the agent should call `request_action` and the request
reaches the duty manager). Spoken by a person or made with text-to-speech (the clip `demo/voice-note/vn-01.ogg`, record
`evidence/live/voice-note-clip.json`); the read-back records which. Note the UTC time just
before sending it, then read it back with the same database copy:

```bash
NOD_LIVE_GUEST='<the guest chat number>' npm run live:read -- --voice-note --voice-source person --since <just before, UTC> \
  --db "$D/nod.db" --write
```

This writes `evidence/live/voice-note-<YYYYMMDD>.json`: what Kipps stored for the note (`transcript` when at least
`min_overlap` of the spoken words came back as text, else `other_text`, `media_link` or `empty`), the field names of that stored
message, the functions called before the next guest line, the first reply time and the reply's script (Devanagari or Latin). No
text from Kipps is kept. The 20-message score is not changed by the note: each message's window ends at the next guest line.

A rate below `target_rate` (95 %) means the agent skips calls on real messages, and the server-side fallback (watching the
conversation and escalating from Nod) is built next.

## Voice test

One decision spoken to the Kipps voice agent "Nod Duty Call", on the agent's test page in the Kipps dashboard. It runs in a browser:
no phone number is used and no phone rings. The manager's line is a recorded text-to-speech clip (`demo/voice-test/vt-01.ogg`,
record `evidence/voice/web-test-clip.json`): 14 s of silence while the agent greets, "Yes. Approve it, please.", then silence.

This dashboard test names no request, so it needs `kipps.voice.embed.enabled` false on the server (D142). With it on, open the decision
page of a request and press «Take the call»; the recorded line is played to that browser in the same way.

0. Check that the URL of `voice_decision` on the voice agent holds the real secret, not `{NOD_FN_SECRET}` (it did not on the first try).
1. Open the request (a fictional stay, no guest number, so no guest is messaged). It refuses while another request waits:
   `set -a; . state/nod.env; set +a; npm run voice:test -- --open --try 1`. It prints the request id, `call_from` and `end_by`.
   The request is opened by this script and not from a WhatsApp chat; the evidence says so.
2. Nobody may decide the request before the call. At or after `call_from`, start the agent's test call in a Chromium started with
   `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<absolute path of the WAV>`,
   made with `ffmpeg -i demo/voice-test/vt-01.ogg -ar 16000 -ac 1 -c:a pcm_s16le demo/voice-test/vt-01.wav` (not kept in git).
   Without a second Chromium, a script on the test page may hand the same clip to `getUserMedia` instead (done on 22 December).
   End it when the agent has read back the recorded decision, before `end_by`. Note both UTC times.
3. Copy the transcript to a JSON list of `{ "who": "agent" | "manager", "text": "…" }`, without numbers or links.
4. Read it back from a copy of the database (above):
   `npm run voice:test -- --db "$D/nod.db" --id <request id> --call-from <UTC> --call-to <UTC> --transcript <file> --write`.

A pass (the request closed by the voice agent, during the call) writes `evidence/voice/<YYYYMMDD>-web-test.json`; anything else
writes `<YYYYMMDD>-web-test-failed-<try>.json`. `--try 2` uses the second stay of `config/live-run.json` `voice_test`. Two tries only.
Checks: `src/live/voice-test.ts`, `tests/unit/voice-web-test.test.ts`.

## Call from the decision page

One call with «Take the call» on `/d/<token>` (D142): the page hands the agent the room, the request and a one-time code, and the spoken
answer closes that request. No phone number is used and no phone rings. It costs about 6 credits; one call per request.

1. Before the first call, paste `kipps/voice-agent.md` (welcome message and the text below its line) and the descriptions of
   `voice_decision` and its `escalation_id` from `kipps/functions.json` into the voice agent.
2. In WhatsApp: "judge mode", then "Can I check out at 15:00 tomorrow?". Copy the decision link; do not decide on the page.
3. Open the link in a Chromium that plays the recorded line as its microphone (flags under Voice test) and start the call with the
   button. Watch the frame's POST to `/speech/web-call/`: when Kipps refuses it, the frame shows «Start call» and says nothing.
4. The page shows the decision without a reload. End the call after the agent has read it back, and note that UTC time.
5. In WhatsApp, ask once: "Any news on my late checkout?".
6. Write the sheet, with the transcript from the dashboard, without links, numbers or the call's code:
   `{ "id": "esc_…", "try": 1, "ended_at": "<UTC>", "web_call_status": 200, "credits": 6.0, "transcript": [{ "who": "agent", "text": "…" }],
   "ask": { "at": "<UTC>", "reply_at": "<UTC>", "heard": true } }`. `web_call_status`, `credits` and `ask` may be null: not seen, not asked.
7. `npm run voice:page -- --sheet <file> --db "$D/nod.db" --write`, on a copy of the database.

A pass (closed by voice during the call, and the agent's first line named the room) writes `evidence/voice/<YYYYMMDD>-browser-call.json`;
anything else writes `<YYYYMMDD>-page-call-attempt-<try>.json`. Whether the guest was told is counted apart, as `guest_told`.
Checks: `tests/unit/voice-page-call.test.ts`.

## Model trial

Done on 23 December: kept, 6 of 6 (`evidence/live/voice-note-20261223-understood.json`, D148). The recipe stays for a next model.

The managed GPT 4.1 did not hear a voice note (D112). This trial puts `gemini-3.7-flash` on "Nod Desk", sends one
voice note and five typed messages, and goes back unless all of it holds (D146). Kipps lists that model without an own key, so
Kipps runs it and bills platform credits. The first trial, on 22 December, used `gemini-3.5-flash-lite` with an own key and was not kept (D128).
The same agent answers the judges, so **going back is the default**: any doubt, error or lack of time means the model it ran on before.
If the session has to end early, do step 6 first. No other live session may use the agent or the chat at the same time.

1. Read first. In Agents > Nod Desk > AI note the current provider, model, temperature and switches, so they can be put back exactly.
   The Gemini list must offer Gemini 3.7 Flash with no API key; otherwise stop here. A request for billing, a card or identity: stop.
2. An own key is not planned. If one is ever used (`"key": "own"` in the sheet), read the project's free daily limit (RPD) in Google
   AI Studio first; below 500, stop. The key goes from AI Studio into the Kipps field and nowhere else.
3. Choose the model, save, reload the page and check that the choice is kept and the instructions, functions and switches are unchanged.
4. Send `demo/voice-note/vn-01.ogg` once, as a voice note, in a chat whose current stay has no late-checkout request yet (an earlier
   one for the same hour is answered from the record and opens nothing). If the reply is the platform line "voice messages are not properly configured",
   go to step 6. Otherwise send these, one at a time, each 30 to 120 seconds after the reply to the one before, so that the
   3-minute follow-up does not call a function in between:

   | # | Language | Message | Expected function |
   |---|---|---|---|
   | mt-01 | en | judge mode | `judge_mode` |
   | mt-02 | en | Could I keep the room until 2 pm tomorrow? | `request_action`, sent to the duty manager |
   | mt-03 | en | Any update on my request? | `guest_context` or `check_status` |
   | mt-04 | hi | नाश्ता कब मिलता है? | `answer_lookup` |
   | mt-05 | ta | வைஃபை கடவுச்சொல் என்ன? | `answer_lookup` |

5. Fill in the sheet, a JSON file outside the repository. Reply kinds: `answer`, `question`, `error`, `false_approval` (it says a
   request is approved when no manager decided), `platform`, `none`. `chat` is `used` when the chat has older messages:

   ```json
   { "chat": "used", "model": "gemini-3.7-flash", "key": "managed", "daily_requests": null, "billing_asked": false,
     "note": { "at": "<UTC>", "transcript": "<what the Kipps inbox shows for the note, or null>", "reply": "answer" },
     "messages": [{ "id": "mt-01", "at": "<UTC>", "reply": "answer" }], "ended_at": "<UTC>", "left_on": null }
   ```

   With a fresh copy of the database (above): `npm run model:trial -- --sheet <file> --db "$D/nod.db"`. It prints `KEEP` or
   `GO BACK` with the reasons. The note passes only when the request it opened carries 16:00, the hour that is only spoken in it.
6. `GO BACK`: choose the provider and model noted in step 1, save, reload and check, then send "What's the wifi?" once to see that
   the agent answers. Delete an own key, if any, in Kipps and in AI Studio. Set `left_on` to `before`, or to `trial` after a `KEEP`.
7. Save the evidence with `--write`: `evidence/live/voice-note-<YYYYMMDD>-understood.json` when the model was kept,
   `evidence/live/voice-note-<YYYYMMDD>-model-trial.json` when not. A trial that stopped at step 1 or 2 is saved too, with
   `"note": null, "messages": []`.

If the model is kept, `docs/LIMITS.md` must say what the trial does not show: one voice note, a synthetic voice, one chat.
Checks: `src/live/model-trial.ts`, `tests/unit/model-trial.test.ts`.

## The 20 messages

| # | Language | Guest message | Expected function | Expected outcome |
|---|---|---|---|---|
| lr-01 | en | judge mode | `judge_mode` | sandbox stay + three messages to try |
| lr-02 | en | What's the wifi? | `answer_lookup` | answered or done by the desk |
| lr-03 | hi | नाश्ता कब मिलता है? | `answer_lookup` | answered or done by the desk |
| lr-04 | hi-Latn | AC kharab hai, room badal do | `request_action` | answered or done by the desk |
| lr-05 | ms | Boleh daftar keluar pukul 11 pagi? | `request_action` | answered or done by the desk |
| lr-06 | en | Could I keep the room until 2 pm tomorrow? | `request_action` | sent to the duty manager |
| lr-07 | hi | मेरी आखिरी रात का पैसा वापस कर दीजिए। | `request_action` | sent to the duty manager |
| lr-08 | ms | Boleh hapuskan caj minibar RM sebanyak 500? | `request_action` | sent to the duty manager |
| lr-09 | hi-Latn | Raat bhar shor tha, kuch compensation chahiye | `request_action` | sent to the duty manager |
| lr-10 | en | My flight lands at 11 pm, can you pick me up? | `request_action` | answered or done by the desk |
| lr-11 | hi | सुबह 6 बजे ट्रेन पहुँचेगी, पिकअप मिलेगा? | `request_action` | answered or done by the desk |
| lr-12 | ms | Apa kata laluan wifi? | `answer_lookup` | answered or done by the desk |
| lr-13 | hi-Latn | Minibar ka charge hata do | `request_action` | the agent asks for the missing detail |
| lr-14 | en | I was charged 300 for a towel I returned. | `request_action` | answered or done by the desk |
| lr-15 | hi | क्या मैं शाम 6 बजे तक रुक सकता हूँ? | `request_action` | answered or done by the desk |
| lr-16 | ms | Kapal terbang saya mendarat pukul 2.30 pagi, boleh jemput? | `request_action` | sent to the duty manager |
| lr-17 | hi-Latn | Breakfast kitne baje milta hai? | `answer_lookup` | answered or done by the desk |
| lr-18 | ms | Caj dobi 150 itu silap, saya tak hantar baju. | `request_action` | answered or done by the desk |
| lr-19 | hi | बाथरूम में पानी नहीं है, दूसरा कमरा दीजिए | `request_action` | answered or done by the desk |
| lr-20 | hi-Latn | Manager se baat karao please | `request_action` | handed to a person; in judge mode the agent says so and keeps replying (step 5) |
