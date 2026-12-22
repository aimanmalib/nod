# DESIGN

Read this before writing a screen. It is the contract the code follows, and the tests enforce the parts that can be measured.

## The first screen

A stranger decides in the first screen whether to keep looking. It carries five things, in this order, and nothing else:

1. **One sentence that names the problem.** Not the product, not the technology. `hero.title` in `messages/*.json`.
   Here: "Your guest is still waiting for one yes." If a stranger cannot say what is wrong in the world after reading it, rewrite it.
2. **What the product is, for whom**, in one sentence (`hero.lead`).
3. **The product itself**, built from the same components the app uses, playing one run on load. On a laptop the guest's chat
   sits in a drawn phone and the manager's decision card lands in front of it (`HeroPhone`). On a phone the guest's words and the
   card stand side by side with no frame, and the run ends on the guest's answer (`HeroCard`), ABOVE the button: a first screen that is only text loses the reader.
4. **One primary action** that starts the real product (`hero.primary` → `/try`). One accent-coloured button per screen.
   No second link that goes to the same place under another name.
5. **How it works, in one sentence** (`hero.how`): the mechanism, not a slogan. "Who decides?" is the first question
   anyone asks. Then one line on what trying it costs them (`hero.proofTry`). Write to the user, not to the judge.

Above it sits the event strip: what this build is, what is fictional, and links to slides, demo video and source (`kit.config.json`).
Below it, `components/home/`: the night without Nod (the one ink band), save / action / follow-up each beside the thing it
leaves behind, where to try it, how each Kipps part is used and how live it is, who talks to whom (lanes whose bars touch, no
connector lines), the suite as one square per conversation, and questions. Numbers are read from `evidence/`, minutes from `config/`.

**At least one real image on the first screen.** The logo is an `<img>` of the generated `app/icon.svg`, a chat bubble with one
yes in it. The same yes is the stamp that lands on the card.

**The hero shows the moment of the decision.** The headline names the wait; the picture shows the one tap that ends it.

Keep one name for one thing. The manager's button says "Approve"; the status says "Approved".
Words a visitor has never heard ("demo stage", "judge path", "endings") do not go on the first screen.

## One vertical flow

The app is one flow, end to end, on synthetic data, with no wallet, login or key:
`/` (the pitch) → `/try` (pick a guest message → Nod works → you play the manager → the guest is told) → `/stage` (every actor on one screen).
`/dev` shows every component in every state. A second flow is a second product; do not start one.

## Tokens

Values are measured, not picked. Chain: `design/tokens.json` (values) + `kit.config.json` (this entry's identity)
→ `npm run tokens` → `app/tokens.css` + `app/icon.svg` → mapped to Tailwind names in `app/globals.css`.
Change the look by editing the two JSON files. Components contain no colour or size literal (`npm test` fails if one appears).

| Role | Tailwind name | Light value | Use |
|---|---|---|---|
| Page | `background` | `#fffcf6` | page, cards, device screens |
| Ink | `foreground` | `#181818` | text, rules, device bezels, selected state |
| Accent | `primary` | `#ff2f00` | the one primary button, progress, the stamp. Never body text (3.6:1) |
| Accent soft | `accent` | `#ffdfd4` | the guest's own words, nothing else |
| Quiet fill | `secondary`, `muted` | ink 6 % / 4 % on page | the hotel's replies, secondary badges |
| Rule | `border`, `input` | `#e3e1db`, ink 28 % | table rows, field outlines |

Light is the base (`kit.config.json` → `theme`); `followSystem: true` adds the dark theme under `prefers-color-scheme: dark`
(page `#0b1010`, ink `#fafafa`, accent soft `#2d140e`, rule `#282c2c`; every contrast floor is checked for both themes by
`npm run tokens`). In dark, the drawn devices are a lifted charcoal (`frame`) and the ink band (`ink`: notice strip, the night
section) stays a dark surface instead of flipping into a white slab. One accent. Set `accent` to a hex to rebrand; text on the
accent is chosen by measured contrast.

**Type.** Figtree for everything, Geist Mono for data only (clock, room numbers, booking codes). Self-hosted in `public/fonts`, OFL.
Seven sizes, fluid between phone (390 px) and desktop (1440 px): `text-7xl` hero · `text-3xl` page and section titles ·
`text-xl` sub-headings and captions · `text-lg` lead · `text-base` body · `text-sm` notes and controls · `text-xs` small data.
Headlines are bold with `tracking-display`. Sentence case everywhere. Lines stay under about 70 characters (`max-w-prose`).

**Space.** Tailwind's spacing scale on an 8 px unit; `mt-section` / `pt-section` between sections; `max-w-content` (1280 px) page width.
**Shape.** Radius from `kit.config.json` (`radius`), scaled per role (`rounded-lg` controls, `rounded-xl` cards, `rounded-frame` devices).
Flat surfaces: a border OR the one frame shadow, never both, and no card inside a card.

## Components

`components/ui` is shadcn/ui (add more with `npx shadcn@latest add <name>`; keep every control at least `h-touch`).
`components/kit` holds the general parts. `components/product` holds the three actors: guest, manager, board.

| Kit component | What it is for |
|---|---|
| `PhoneFrame`, `BrowserFrame` | The product shown as itself, in CSS-only frames |
| `Stepper` (rail, list) | Timed stepper: the bar fills for as long as the step takes |
| `CountUp` | A number that climbs to its new value (board total, clock) |
| `Stamp` | The outcome landing, in one word; accent = solid red, dark letters |
| `Segmented` | Two to four exclusive choices, as native radios |
| `NoticeBar`, `BuildStatus` | The honest strip on top, the honest table at the bottom |
| `LangToggle`, `Providers`, `useT()` | Language switch and text lookup |

`lib/machine.ts` is the state machine for one request; `lib/run.ts` plays it against the clock. Hero, `/try` and `/stage` all read it.
`data/demo.json` holds step timings, the three conversations and the board's seed rows.

## Motion

- Animate `transform` and `opacity` only. No animated `filter: blur` or `backdrop-filter` (it crashes WebKit), no glass header.
- One unprompted moment per page: the hero run plays once. Everything else answers an action.
- The wow is something that moves and means something: several devices in one screen, a stepper against a clock, a total that climbs.
- `prefers-reduced-motion`: transforms are dropped and the hero shows its end state. State still changes.

## Every screen has all its states

Empty, working, done, and at least one failure that says what happened and what to do next, in the interface's voice.
Buttons say what they do, and the toast repeats the same words. Errors do not apologise and are never vague.
Focus moves to the heading when the state changes; status text is `aria-live`. Every tappable thing is at least 44 px.

## Words

All visible text lives in `messages/en.json` and `messages/ms.json` (same keys, tested). No text in components.
`{name}` and `{event}` come from `kit.config.json`. Name things the way the user would, not the way the system is built.

## Not here

Purple or blue gradients, emoji as icons, a grid of identical cards, rows of decorative line icons, eyebrow labels in capitals,
decorative numbering (01 / 02 / 03), stock photos, "seamless / unlock / revolutionize", fonts or icons from a third-party CDN.

## The manager's card

One card, four lines, two buttons. The order never changes: what the guest asks, what was tried, the rule, the suggestion (bold).
Its sentences are English because the WhatsApp template is English; its labels follow the interface language.
Where space is short the card drops lines from the middle, never the buttons.

## Changing the share card

`npm run build && npm run start`, then `npm run og` in another terminal: it redraws `public/og.png` and `app/apple-icon.png`.
