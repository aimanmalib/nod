# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- The README gives the WhatsApp number of Nod Desk, with a link that opens the chat with «judge mode» typed in (D162).

### Fixed
- The macOS job of the public CI asked for a runner image GitHub no longer offers and never started; it now runs on macOS 15,
  on an Intel runner because the Apple silicon ones were out of capacity.

### Changed
- The README screenshots and the video thumbnail are taken again from the hosted v1.0.17; what they show is the same.

## [1.0.17] - 2026-12-23

### Added
- The call from the decision page worked on Kipps on 23 December, on its first try: the voice agent read out the room and the request, a
  recorded «approve» closed it, and the guest was told in WhatsApp. No phone rang (D155).
- WhatsApp readings of v1.0.16: a guest who names no room type is moved at once, and «cards» starts with who is waiting (D155).
- The 20 WhatsApp messages again on 23 December, on the model the agent now runs on: 19 of 20 right function calls, and all five planned
  escalations decided within 5 minutes. Three Tamil messages: 3 of 3 (D156).

### Changed
- Limits: Kipps did run the manager's alert workflow, hours late, and it failed at the notification step. Read again at 10:53 UTC on
  23 December; no error text is given (D161).
- The form's Kipps answer says what a judge can try now: the call from the decision page and the rating question that comes with the
  decision. Both cite their reading of 23 December (D160).
- README, form, limits, site and slides quote the run of 23 December instead of the one of 22 December (D156).
- README, limits, judge guide, site and slides cite the call of 23 December instead of the web test call of 22 December (D155).
- The README, the submission form and the site link the eighth demo video (https://youtu.be/k-1_duaHwZA, 3 min 19 s); the fourth
  stays unlisted and is linked from nowhere (D159).
- The demo video has an eighth cut, 3:18.6. It opens on the WhatsApp session of 23 December (D154), plays the call from
  the decision page with the Kipps voice agent's own voice, shows Hindi, Hinglish, Malay and Tamil chats of that day, and quotes 19 of 20 (D158).
- The README screenshots and the video thumbnail are taken from v1.0.16.

### Fixed
- The decision page lists only answers that can be carried out. A refund whose amount was 0 offered «a full refund» that was then refused; it
  now offers one night's rate. A complaint offered a late checkout with no hour; it now offers 13:00, and not to a guest who already
  leaves later (D157).

## [1.0.16] - 2026-12-23

### Added
- «Take the call» on the decision page: the Kipps voice agent opens in the browser, is given the room and the request, and the spoken
  answer shows on the page without a reload. A one-time code ties the call to its request; no call without it decides anything. Not tried
  on Kipps yet (D142).
- `kipps/follow-up.md`: the setting and text of Kipps' AI Follow-up, meant to tell a waiting guest the decision. Switched on
  on 22 December; it sent nothing in three silences (D140, D143).
- `demo/photo/`: a drawn picture of a leaking air conditioner, for one live test of the photo rule.
- The demo video plays on the home page; nothing is asked from YouTube before the tap (D144).
- `npm run voice:page`: reads a call from the decision page back from the server's rows; only a call that passed gets the name the public
  texts may cite (D150).
- `kit.config.json` proposes the GitHub topics of the repository, and `evidence/credits.json` has the four wallet readings since the
  22 December re-run; a test keeps it as new as the newest live evidence (D151).

- `kipps.guest_notice`: a second Kipps workflow can write to a guest whose request was decided. Off, and no workflow exists yet (D152).

### Changed
- The voice agent's text names its escalation id once; it used to say that a browser call has none and, further down, that it does (D150).
- The demo video has a sixth cut, 3:08.8, not uploaded yet: the stale scenes are out and the numbers are those of 22 December (D149).
- The live agent runs on Gemini 3.7 Flash, run by Kipps with no own key. It understood a Hindi voice note and called the server for
  five of five typed messages; GPT 4.1 had missed the same clip three times (D148).
- README, limits and judge guide put results first (D145): the README's tables link to its Limits section for what failed, LIMITS opens
  with an overview, and the judge guide lists the WhatsApp steps with what each gave on 22 December.
- `/board`: judge-mode requests that nobody answered move to «Earlier test runs» after 30 minutes. That group is its own section and
  shows its total and how many got no answer (D144).
- On a phone, the Kipps parts are cards, Play on `/stage` scrolls to the screens it changes, and the hero ends on the guest's answer
  (D144).
- The agent's rule for a manager's typed decision holds no example code any more (D140).
- The agent saves a bare number from 1 to 5 as a rating before it thanks the guest, and always names a request type for a photo: on
  22 December a «5» was lost and a photo was refused. Both worked on WhatsApp on 23 December (D143, D153).

### Fixed
- A guest who names no room type is moved by the rules even when the agent passes «any» as the type; on 23 December that went to the
  manager (D153).
- «cards» lists requests still on the clock before those that ran out, and drops a judge's unanswered request when the board does: old
  test requests hid a waiting guest on 23 December (D153).
- `request_action` without a request type it knows asks the guest one question, in their language, instead of answering Kipps with
  HTTP 400. A photo arrived that way on 22 December (D152).
- The «Yes» stamp is solid red with dark letters: red letters on the page measured 3.6:1. On a 320 px screen it lands inside the drawn
  phone (D144).
- The decision page showed an internal id as the decider after a spoken decision; it now says who decided and that it was on the call.

## [1.0.15] - 2026-12-22

### Added
- The duty manager is alerted on their own WhatsApp through a Kipps workflow when a card is sent and again five minutes later; none after a
  decision, none in judge mode, none outside the hours Kipps delivers. Arrival is not measured yet (D138).
- A switch, `manager_inbox.links`, takes decision links and codes out of the «cards» list. It is on, so nothing changes yet (D139).
- The chat answer that carries a manager's decision asks for a rating from 1 to 5, once per request, and a bare number is enough to
  answer it. The rating template no longer follows it (D136).
- The agent's instructions carry the hotel's fixed facts (wifi, breakfast, check-in and checkout, parking, laundry, lake rooms, emergency
  lines), built from config by `npm run kipps:kb`, and forbid making up a network name, a password, a time, a place or a price. A rule for
  photos is written too. Neither is on the live agent yet (D134).

### Fixed
- «The AC is broken, change my room» is no longer answered with a question about the room type: the guest gets a free room of the type
  they have (D137).
- A guest who asks for news of a request hears the manager's decision from `guest_context` too, not only that it was closed (D137).
- A judge who asks for a person, reports danger or takes a request over is no longer left with a silent agent: in judge mode the answer
  says that a real guest would now be with a person, and the agent stays in the chat. Guests are handed over as before (D133).
- A judge has 10 real minutes to decide a request instead of 3, and the line with the decision link says so. The reminder and the backup
  step still run on the fast clock (D133).
- A guest who asks for a person again, or reports danger again, is handed over again once the earlier request has run out. Two guests who
  send the same words without a booking code no longer block each other (D132).

### Changed
- `/stage`, `/try` and the home page show the broken AC as settled by the rules (a move to room 104) and a 15:00 checkout as the request
  that goes to the manager, which is what the desk does (D137).
- The form and README give the size of the problem with one sourced figure (J.D. Power's 2025 North America hotel study), and say that a
  security report was sent to Kipps privately on 22 December. The platform feedback has a sixteenth row, on voice notes (D135).
- The README, form, site and deck quote the latest run of the 20 WhatsApp messages (22 December): 18 of 20 right function calls, 5 of 5
  planned escalations sent to the manager. The limits name the two wrong answers given without a call, the guest who was not handed
  to a person, and that no request was decided in that run (D131).
- The fifth video cut shows the web test call of 22 December: the call panel while the recorded line plays, then the Kipps log with
  the approval. The linked video is still the fourth until the 20-message re-run is read (D130).
- The limits record the trial of an own-key model on the live agent: the Hindi voice note was understood, none of the five typed
  messages called a function, and the managed model was put back (D128).
- The judge credit reserve is 300 again, because no voice number is bought; the limits give its price and what would be left (D129).

## [1.0.14] - 2026-12-22

### Fixed
- The home page's voice row says «Live, measured» and cites the web test call, like its text (D126).

## [1.0.13] - 2026-12-22

### Added
- One spoken decision on Kipps: in a web test call the voice agent recorded a recorded-voice «approve» and closed the waiting
  request; no phone rang. The first try, refused because of a placeholder in the function's address, is kept with its cause (D126).

### Fixed
- The voice test's reader no longer counts a function call made after the call it reads.

### Changed
- The limits record the repeat of the judge-mode session of 21 December: no function was called and no decision link appeared in
  an old chat; the README counts five false approvals by the agent instead of two, with the two in the host-name tries of 21 December
  now marked in their evidence file (D123).

## [1.0.12] - 2026-12-22

### Changed
- The README, the submission form and the site link the fourth demo video (https://youtu.be/VI-k20uzGm8, 3 min 28 s); the third
  cut stays unlisted and is linked from nowhere (D122).

## [1.0.11] - 2026-12-22

### Changed
- README rewritten for a two-minute read: the promise, three live proofs and the judges' path come first; the table of pages
  moved to `docs/JUDGE-GUIDE.md` and the details of the limits to `docs/LIMITS.md` (D119).
- Demo video, fourth cut (3:28): opens with the problem, shows only chats from the run each label names, adds the approved
  templates and a rule from the config file, and has no silent scene. Not uploaded yet (D120).
- The limits and the README say the agent has read a guest's Kipps contact back once in a chat, with the reading.

### Fixed
- Judge mode: asking for the same thing again opens a new request with its decision link when the earlier one ran out or is old,
  and shows the link again while it is still open (D121).
- A request that ran out to a final default no longer answers the same ask with «already with the manager» (D121).
- The video's chat crops are pinned to their source frames by hash: reused frame names had put a black panel and failed replies
  into the third cut (D120).

## [1.0.10] - 2026-12-21

### Added
- After a decision on a judge-mode request, the decision page offers «Back to the guest chat», which opens WhatsApp with
  «status <code>» typed in. Other requests do not show it (D116).
- Voice route `web_call`: an unanswered request moves to the voice step without any phone call, and `voice_decision` takes a
  decision without an id when exactly one request waits there (D117).

### Changed
- The judge-mode reply and the manager's list no longer ask for a typed «approve» with a code: the signed decision link is
  the way to decide. `decide_request` still serves a manager who types one (D114).
- The agent's instructions start with one rule above the others: call a function first on every message and never answer from
  earlier answers in the chat. A question about how a request went goes to `check_status` or `guest_context`, not to a new
  request, and four function descriptions now start with when to call them (D115).

## [1.0.9] - 2026-12-21

### Added
- `decide_request`: the duty manager can decide a request by typing approve, change or decline with the four-digit code
  on the card in the bot's own chat. Only a listed manager, or the judge-mode chat that opened the request, may decide; a
  guest who types the code is refused. A code works once, expires with the card's links, and a request takes no more codes
  after five wrong ones (`reply_codes`, migration 15, D100).

### Changed
- The agent's instructions call `guest_context` first on a message without a booking code, so a known number with a
  current stay is not asked for the code again (D108); the functions are served from a DNS-only host name (D110).
- The README, the submission form and the site link the third demo video (https://youtu.be/AlM8BeLItiQ, 3 min 32 s);
  the second cut stays unlisted and is linked from nowhere (D105).

## [1.0.8] - 2026-12-20

### Fixed
- A restart in the middle of a request no longer loses the guest's number: it is kept in the database next to the request
  (`guest_phones`, migration 14), so the decision still reaches the guest and the Kipps contact still moves on. The judge-data
  purge deletes every stored number (D92).

### Changed
- `/board` keeps requests from earlier test runs (`config/nod.json board.archive_before`) in a closed group under the decided
  lane; nothing is deleted and the figures still count them (D93).
- The demo is watched, and the judge credit reserve stays locked, through 7 January 2027 (D94).

## [1.0.7] - 2026-12-20

### Fixed
- A manager's decision on any request of the stay, not only the newest, is carried in the guest's next `request_action` or
  `answer_lookup` reply, once; a decision made after the guest heard the expiry default is told again (D90).
- The duplicate reply no longer quotes the internal request id to the guest, in all four language files (D90).

## [1.0.6] - 2026-12-20

### Changed
- The home page's live-run notes add the four messages asked again after the fixes of D81 (4 of 4 right calls,
  `evidence/live/20261220-rerun.json`, kept apart from the 18 of 20) and say that a live request pushed a card and the guest
  update, accepted by Kipps with arrival not recorded (D89).
- `live:read --tag <name>` writes a short re-run to its own evidence file (D89).

## [1.0.5] - 2026-12-19

### Changed
- Demo video, second cut (3:51.8, D86): the template card shows all eight approved templates, the suite card 47 of 47 with 17
  escalations, the closing line says no phone has rung for the voice call; five scenes cut, including the manager inbox line no
  WhatsApp run has shown. `video/demo.srt` follows the new cut. The uploaded first cut stays linked until the new one is uploaded.
- The README header and thumbnail, the form sheet and the home page's judge steps link the second cut
  (https://youtu.be/KEORZb2CeD0, 3 min 52 s); the first cut stays unlisted and is linked from nowhere (D87).
- The hourly demo watch runs until 4 January; the judge-text purge stays on 30 December and no longer ends the watch (D84).
- README, form draft and talk script give one sourced count each: 12 template files with 8 submitted and approved, ten
  functions on the live agent with five delivered from a chat so far, Send WhatsApp Notification on the agent. Two form
  sentences no WhatsApp run has shown yet were removed. README screenshots retaken from the hosted demo at 1.0.4.
- README screenshots retaken from the hosted demo at 1.0.3 (light and dark); the stage now shows templates as live.
- The live agent now holds ten API functions (`manager_cards` added; reading of 19 December 16:56 UTC). The README, form
  draft, deck, talk script and home page say ten, the architecture picture lists `manager_cards`, and a test ties every such
  count and name to `evidence/templates.json`.

## [1.0.4] - 2026-12-19

### Added
- A refused Kipps function call is logged with the part that failed (path secret, `X-Nod-Key` missing or wrong), a user
  agent cut to 60 characters and the body's key names; no secret and no body value is written (D79).
- After a manager decides, the guest's next `request_action` or `answer_lookup` for that booking carries the decision in
  the guest's language, once; the live reader counts it as answered only when the reply names the same request (D80).

### Changed
- A guest who asks for a person is handed over without being asked why: `human_request` requires no field and its reason
  is filled from the guest's words; the offline suite has 47 scenarios, 17 of them must escalate (D81).
- `/try` answers the guest in the language the manager message was written in (Hinglish, Hindi, Tamil, Malay), and the
  agent rules show how to keep the guest's script (D82).
- The hero phone on the home page is full on first paint; only the steps after the manager's card animate (D83).

## [1.0.3] - 2026-12-19

### Fixed
- Judge mode: the reply of `request_action` now ends with the decision link in the guest's language, and rule 5 of the agent
  passes that line on. The judge plays the duty manager and can approve without a second function call, which Kipps failed to
  deliver in three WhatsApp tries (D78).

## [1.0.2] - 2026-12-19

### Added
- `manager_cards`: the manager's waiting decision cards under a new function name, with `phone` optional. In two WhatsApp
  tries Kipps marked `manager_inbox` failed without reaching the server; rule 11 of the agent now names `manager_cards`
  (D77).
- The function route answers any method other than POST with 405 and one log line naming the method and function.

### Fixed
- `docs/LIMITS.md` no longer says the workflow flow's reminder template (`nod_manager_card_short_en`) is unapproved: the
  committed template reading of 19 December lists it as approved. A unit test now fails when a doc calls the flow's
  template unapproved while that reading approves it.

## [1.0.1] - 2026-12-19

### Added
- `video/demo.srt`: subtitles for the demo video, generated from the same caption clips as the burned-in captions (`npm run video:srt`, D70).

- `npm run kipps:template-send` can send the approved manager card once a day with its sample slots (D71); one card was sent to the duty manager and Kipps answered 200.

### Changed
- All eight WhatsApp templates are approved (reading of 19 December). README, Limits, the submission answers, the deck, the talk and the home page now say so, and that no live request has pushed a card yet.

### Fixed
- `docs/LIMITS.md` no longer says `guest_context` is missing from the live agent: the committed reading lists it, and neither live run called it. A unit test now fails when a doc calls a function in that reading missing.

## [1.0.0] - 2026-12-19

### Added

- The demo video (4 min 33 s, unlisted on YouTube) is linked from the README header, the home page's judge steps and
  notice bar (`kit.config.json video`) and the form draft (D69).

### Changed

- Demo video: the opening and the limits scene show the real WhatsApp chat from the second live run (chat pane only), and the
  limits line quotes that run: 18 of 20 right calls, 3 of the 5 planned escalations reached the manager (D67).
- Demo video labels: the "real WhatsApp chat" badge shows only while a chat crop is on screen (opening and limits scene); the
  demo-site card after it is labelled as a replay of a sample request, and the name card says only that the data is fictional (D68).

## [0.2.21] - 2026-12-19

### Changed

- Home page, README, form draft, deck and talk script quote the second live WhatsApp run (18 of 20 right calls, 3 of 5
  escalations reached the manager, Contacts saved from a real chat) and nine agent functions (D66).

### Added

- `live:read` counts the requests the server-side monitor opened in a live run beside the agent's escalations
  (`escalations.monitor`, `monitor_by_why`, `reached_manager`); the agent's score is unchanged (D62).

## [0.2.20] - 2026-12-19

### Added

- The monitor closes the three gaps of the first WhatsApp run (D61): a reply that asks leave to act («would you like me
  to…») with no call opens a request; a chat that asked for judge mode with no numbered `judge_mode` call gets a sandbox
  stay linked to its number (nothing is sent to it); and, in such a chat, a request stuck at «booking code?» because no
  number arrived is opened on that stay. Word lists and switches in `config/nod.json` `watch`.

### Changed

- Agent rules 5 and 9: call `request_action` as soon as the guest asks, never ask whether to send it, never mention the
  manager without `sent_to_manager`; «judge mode» = `judge_mode` first and alone.
- The demo video is rebuilt at 4:23 from the hosted 0.2.19 screens: the limits line gives the first WhatsApp run as
  measured, and a new line shows the four templates Meta approved and the one test send (D60).
- The hourly demo watch now runs until 29 December (five days past the announced results) instead of stopping on the
  results day; the judge-text purge on 30 December is unchanged (D59).
- README pictures shot again from the hosted 0.2.19 in light and dark; a reader in GitHub's dark theme gets the dark pair.
  `scripts/shots.mjs` takes the colour scheme and also shoots the manager's card on `/try` after the guest message is sent.

## [0.2.19] - 2026-12-19

### Added

- The site follows the visitor's light or dark setting. Both themes come from the same token file, with contrast checked
  for each; drawn phones and the dark bands stay dark surfaces in dark mode.

### Fixed

- The floating manager card on the desktop home page has one edge (its border), not a border inside a shadow.
- The credits panel in Settings names the voice-call stop instead of showing a raw key.

## [0.2.18] - 2026-12-18

### Changed

- The home page notes on message templates say what WhatsApp has approved (the rating and fix-check questions in English
  and Hindi) and what still waits (the manager's card and guest updates), read from `evidence/templates.json`.
- The submission answers, README, Limits and deck follow the current evidence (four of eight templates approved, both voice
  routes refused once, suite language counts 13 and 11).

## [0.2.17] - 2026-12-18

### Added

- Every authorised API function call is recorded with the milliseconds Nod took to answer, including an unknown function name
  or a body that is not JSON; the live run readers print the median, p95 and the count over the 5-second limit (D55).
- Reading a live run back after every 4 sends keeps the reply times an earlier read of the same run found (D55).

### Changed

- Agent instructions open with the `{{phone_number}}` placeholder and pass it as `phone` to every function that takes it; Malay
  guests are answered in Malay and never asked to write in another language (D54).

## [0.2.16] - 2026-12-18

### Added

- API functions take the sender's number from a header, query parameter or body key the platform adds (D53), because spike S1
  measured on the live run of 18 December that 0 of 13 calls carried it in `phone`. Each call records where the number came
  from and the names of the request's keys, never values (migration 11); `npm run s1:read` counts calls per source.

## [0.2.15] - 2026-12-18

### Changed

- The home page states the measured live run of 18 December (12 of 20 right function calls, 0 of 5 escalations, cause fixed
  in D49) instead of saying no guest conversation was measured; README, limits, form draft and deck say the same.

## [0.2.14] - 2026-12-18

### Added

- Missed-message monitor on the hosted demo (D51, D52): every minute the server reads the WhatsApp conversations in Kipps and
  opens one request for a guest message the agent left with no function call (no reply, an error reply, or a promised person
  with no request). `config/nod.json watch.enabled` is now `true`.
- `npm run live:read -- --sends <file>` scores each live-run window from the guest side's logged send times (D50).

## [0.2.13] - 2026-12-18

### Added

- Judge mode by phone (D49): a request with the sender's number and no booking code gets that sender's sandbox stay, so the
  request reaches the manager step even when the agent did not call `judge_mode` (`config/nod.json judge.by_phone`).
  The agent instructions say only `judge_mode` starts judge mode and to retry a failed function once.
- `npm run submission:snapshot` writes a timestamped record of the submission to `evidence/submission/`: the form answers with their
  word counts, the sha256 of the video, thumbnail and deck, and the public links; anything missing is listed and `ready` stays false (D48).
- The live run carries one Hindi voice note (`config/live-run.json` `voice_note`, docs/LIVE-RUN.md): `npm run live:read -- --voice-note`
  writes `evidence/live/voice-note-<YYYYMMDD>.json` with what Kipps stored for it, the field names of that message, the function called
  and the reply's script; no text from Kipps is kept.

### Changed

- Guest updates are a one-slot notice, `nod_request_notice_en` / `_hi` (D44): «There is an update on your request {{1}} …
  Reply to this message to read it.» The guest's reply reaches the agent, whose `check_status` reads the update. Meta filed
  both two-slot versions (`nod_guest_update_*`, `nod_request_status_*`) as Marketing.
- The manager card the server sends is now the short card: three slots, the decision link in the text, no URL button
  (the Kipps template form has no example field for a dynamic button). The button card uses the same text with quick
  replies. The eight-slot card stays in the repo as a draft: Meta refused it with «Params Words Ratio Exceeds Limit».
- Every card slot must be filled before any card goes out (H3), the short card included: the page it links to shows all eight.

## [0.2.12] - 2026-12-18

### Changed

- Guest status updates use the new Utility templates `nod_request_status_en` / `_hi` (D43): Meta filed the old
  `nod_guest_update_*` pair as Marketing. `npm run kipps:kb` removes template files config no longer builds.

## [0.2.11] - 2026-12-18

### Added

- Judge chat in one minute: once `NOD_WA_NUMBER` is set, `/` and `/board` show the WhatsApp chat link with «judge mode»
  typed in, and on a wide screen the same link as a QR code drawn on the server (`uqr`, MIT). Unset, neither appears.
- Manager inbox: a manager on the hotel's list who writes «cards» to the bot gets the waiting decision cards in the chat, each
  with a link signed for them (`manager_inbox`), so a decision needs no approved template.
- Spike S1: each function call keeps whether the sender's number arrived (none, manager or other; never the number);
  `npm run s1:read` writes `evidence/spikes/S1.json`.
- `guest_context`: at the start of a chat the agent reads the guest's saved Kipps contact (room, language, stage; never the
  booking code), so a returning guest is greeted without being asked again. `npm run kipps:context-live` measures it on a
  fictional contact (`evidence/spikes/S9-contact-read.json`).

### Changed

- The offline suite was re-run on the current code (`evidence/suite/offline-202612180033.json`: 46 of 46, 16 of 16
  escalated, 0 wrong). The board, home page, README, judge guide, form draft and regenerated deck now cite that run; the
  deck had still shown the older 44-scenario run.

## [0.2.10] - 2026-12-17

### Added

- Fix check: after a manager approves a room move or a repair, the guest is asked «Is it working now?» (template
  `nod_fix_check_<lang>`, Yes / No) after `fix_check.delay_min`; the agent passes the answer to `record_fix_check`.
- Reopen: a No, or a rating at or below `reopen.csat_at_or_below`, opens the request again once, one step up in priority unless it is already P1 or P0;
  the second card says «reopened» and carries the first attempt, and the contact stage reads `reopened`.
- Two offline scenarios for it (English fix check, Hindi rating): the suite is 46 of 46
  (`evidence/suite/offline-202612171836.json`).

### Fixed

- A sandbox-stay test read the wall clock and failed on days after its fixture date.

## [0.2.9] - 2026-12-17

### Added

- The guest's Kipps contact carries a single-select `stage` (new, in progress, waiting for the manager, decided, closed,
  reopened) on every save and, while a manager is asked, an org member as assignee; measured live once with a fictional
  contact in `evidence/contacts/live-20261217-stage.json`.
- "Every submission must show": the five lines of the Kipps idea sheet, each with what Nod does, its honest state and the
  file that proves it, in the README and on the home page (rows in `data/demo.json` `mustShow`, words in `messages/*.json`).

## [0.2.8] - 2026-12-17

### Added

- A planned live run: 20 guest messages from the suite in `config/live-run.json` and `docs/LIVE-RUN.md`, a
  `function_calls` log of every API function call, and `npm run live:read`, which scores the run from the Kipps
  conversation into `evidence/live/` (D31).

### Fixed

- The `/board` browser test no longer fails when leaving the page cuts a poll in flight (WebKit reported it as an
  access-control error about one run in three); a new test holds a poll open to show the cut is ignored and other
  faults still fail.
- Git tags for every release named here (`v0.1.1`, `v0.2.2` to `v0.2.6` were missing).

## [0.2.7] - 2026-12-17

### Fixed

- The judge data purge (D29) also blanks the typed text kept in each request's `fields` (question, issue, reason, ask,
  location; only the structural keys in `config/retention.json` stay), the template slots of every follow-up (a follow-up
  still waiting is closed, not sent empty) and the answer of each taught answer, so `/board` shows no judge text afterwards.

## [0.2.6] - 2026-12-17

### Added

- Hourly host monitor `scripts/monitor.mjs` (`config/monitor.json`, D29): health and credit reading to
  `state/monitor.jsonl` until the results, one warning after two failed checks in a row, then `POST /api/admin/purge` blanks
  the text guests typed on 30 December and the cron line removes itself. The judge credit reserve stays locked to 3 January 2027.
- `/board/learned`: the owner undoes an answer a manager taught once, with the admin token (PRD §5.6, D28); linked from
  `/board`, in English and Malay.

## [0.2.5] - 2026-12-17

### Added

- Tamil for guests (D27): `config/lang/ta.json`, the templates `nod_guest_update_ta` and `nod_csat_ta`, and four Tamil
  scenarios; the offline suite now has 44 (`evidence/suite/offline-202612171433.json`).
- Demo-day deck (`deck/kandungan.json` → `docs/deck.pdf`), three-minute talk `docs/PRESENTATION.md`, and the phone session
  for the video `docs/OWNER-SESSION.md` (D26).

## [0.2.4] - 2026-12-17

### Fixed

- The follow-up button on `/` keeps its padding when a long label wraps on a 320 px phone.

## [0.2.3] - 2026-12-17

### Changed

- The home page for judges (D24): the work-in-progress strip and the old state table are gone. New sections: the night
  without Nod, save / action / follow-up, where to try it, how each Kipps part is used and how live it is, who talks to
  whom, the suite drawn from its evidence file, and questions. English and Malay.
- `/stage` says on screen that it is a replay.
- README, limits and the form draft say that the WhatsApp number is connected (`evidence/whatsapp.json`).

### Added

- `NOD_WA_NUMBER` (optional, runtime only): puts a link to the agent's WhatsApp chat on `/`.

- The live desk `/board` and `GET /api/board` (D23): requests waiting for a manager with the follow-up ladder and a
  countdown to its next step, decided requests with the person's seconds and the Kipps contact tag, requests the rules
  settled, five figures (share settled without a person, median wait for a person, guest rating, suite escalations caught,
  Kipps credits) and the event log; polled every `board.poll_ms`, English and Malay.
- The submission form draft, `docs/submission/FORM.md` (D22): the Problem and How you used Kipps answers, each claim
  mapped to the file that backs it.

## [0.2.2] - 2026-12-17

Deployed to the hosted demo: the satisfaction question timer and the voice call (switched off) on the server, and the
walkthrough label on `/try`.

### Added

- The voice call to the duty manager (D-N19): the ladder's `voice_call` step calls the primary manager through the Kipps
  Voice Agent, and the gated agent function `voice_decision` records approve, decline or take over; off until a voice
  number exists (`sla.voice_enabled`).
- The satisfaction question after a request closes (D-N18): one `nod_csat_<lang>` template `csat.delay_min` after the
  decision, sent once by the server timer (also after a restart), and the new agent function `record_csat` that keeps a
  1–5 answer on the guest's Kipps contact (`csat`).
- A README for judges with an architecture diagram and the SAVE / ACTION / FOLLOW-UP map, `docs/JUDGE-GUIDE.md`, the n8n
  canvas (`scripts/n8n-canvas.mjs`), and `demo/run.sh` to run the server with Docker alone (D19).

### Changed

- `/try` says on screen that it is a walkthrough, not a live chat: the Kipps conversation API serves web chatbots only and
  answered 400 for the Nod Desk WhatsApp agent (`evidence/spikes/S6-v2.json`, D21).

## [0.2.1] - 2026-12-17

Deployed to the hosted demo with Kipps Contacts switched on.

### Added

- Kipps Contacts as the SAVE step: six custom fields created once, and one contact per guest number saved after a booking
  lookup, after every request status and with the final outcome as a tag; switched on after one live write with a
  fictional contact (`evidence/contacts/live-20261217.json`).
- `npm run kipps:contacts-live`: the live Contacts check (`tests/live/`), outside `npm test`.

### Fixed

- Contacts config uses the key names Kipps measures: `type` for a custom field's type, `search` to look a number up.
- An optional `phone` parameter on `lookup_booking` and `request_action`.

## [0.2.0] - 2026-12-17

Deployed to the hosted demo from commit `a267ccb`.

### Added

- Community files: contributing guide, security policy, code of conduct, this changelog, issue and pull request templates.
- Continuous integration for the public repository: the gate on Ubuntu and the gate under the macOS system bash 3.2.
- Every hotel rule, minute, price and guest text in `config/`, checked by schema before the server starts, and shown
  read-only on `/settings`.
- A deterministic policy engine that decides each guest request.
- A fictional hotel system (rooms, stays, payments) and an event log in one SQLite file.
- An escalation state machine with an SLA ladder that survives restarts, and a word-limited manager card.
- The Kipps agent's five API functions (`lookup_booking`, `answer_lookup`, `request_action`, `check_status`, `judge_mode`)
  behind a secret path, and a guarded Kipps client for manager cards and guest updates.
- The Kipps agent kept as code in `kipps/`: rules, function schemas, templates and knowledge.
- Teach once: a manager's answer to a new question is saved and reused for the next guest, and can be revoked.
- 40 offline guest scenarios with a recorded run.
- The signed one-time decision page `/d/<token>`: Approve, Change, Decline or Take over.
- A tag on the guest's Kipps contact for each final request.
- An n8n flow (`n8n/nod-follow-up.json`) that can send the SLA follow-up ladder through Kipps, fed by
  `GET /api/followup/due` and `POST /api/followup/ack`; `sla.runner` in `config/nod.json` chooses the server or n8n.
- `docs/KIPPS-FEEDBACK.md`: functional issues met on the Kipps API and dashboard, each with the file that records it.
- Fifteen product decisions, one file each, in `docs/decisions/`.

## [0.1.1] - 2026-12-15

### Added

- Page scaffold, design tokens and kit components.
- A scripted guest request played end to end on `/`, `/try` and `/stage`: guest, manager card and front desk board.
- Tests for the request machine, the judge path and the visual floor.
- Hosted demo: named service, data volume, runtime secrets, resource limits and a container health check.

