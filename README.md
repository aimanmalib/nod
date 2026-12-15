# Nod

Nod is a WhatsApp front desk for small hotels and homestays, built on the Kipps WhatsApp AI agent. It answers guests in their own
language, acts inside the property's rules, and when a request needs a person it asks the duty manager for one decision on WhatsApp
and carries it out.

Entry for the **Kipps.AI Developer Hackathon Season 2** (WhatsApp + Kipps), **Track 02 · Support: WhatsApp Resolution + Escalation**.
Built during build week, 13–20 December 2026.

Work in progress: what runs today is a scripted walkthrough in the browser. The full write-up, judge guide and demo links are added before submission.

## Run it

```bash
npm ci
npm run build
npm run start        # http://localhost:3000
```

Node 22 or newer. No account, key or phone number is needed. The hotel, its guests and their bookings are fictional.

| Page | What it shows |
|---|---|
| `/` | The problem, the product, and what is real in this build |
| `/try` | Send a guest message, then play the manager |
| `/stage` | Guest, manager and front desk board on one screen |

## Change it without touching code

| What | Where |
|---|---|
| Name, event, address, links, accent colour, languages | `kit.config.json` |
| Every sentence of the interface, English and Malay | `messages/en.json`, `messages/ms.json` |
| Conversations, timings, board rows, the build-status table | `data/demo.json` |
| Fonts, type scale, spacing, base colours | `design/tokens.json`, then `npm run tokens` |

## Tests

```bash
bash scripts/gate.sh # unit tests, type check, production build
npm run e2e          # WebKit iPhone 13 and Chromium 1440 (needs a build)
```

Design rules: [DESIGN.md](DESIGN.md). Decisions: [docs/02-DECISIONS.md](docs/02-DECISIONS.md). Third-party code: [THIRD_PARTY.md](THIRD_PARTY.md).
