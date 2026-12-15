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
