# Contributing

Thank you for looking at Nod. It is an entry for the Kipps.AI Developer Hackathon Season 2 and is released under a
proprietary licence ([LICENSE](LICENSE)), so pull requests are read but may not be merged during judging. Issues are welcome
at any time.

## Before you start

- Node 22 or newer (`.nvmrc`). No account, key or phone number is needed to run or test the project.
- `npm ci`, then `npm run dev` for a local site at http://localhost:3000.
- Read [DESIGN.md](DESIGN.md) for the design rules and [docs/02-DECISIONS.md](docs/02-DECISIONS.md) for the decisions so far.

## Making a change

1. Open an issue first for anything larger than a typo, so we can agree on the approach.
2. Values that may change (prices, minutes, limits, texts, lists) belong in `config/`, `messages/` or `data/`, not in code.
   The table "Change it without touching code" in the [README](README.md) shows where each one lives.
3. Every interface sentence needs an English and a Malay version (`messages/en.json`, `messages/ms.json`).
4. Keep source files under 300 lines; split a module before it grows past that.
5. A bug fix comes with a test that fails without the fix.
6. A decision that changes an earlier one gets its own record in `docs/decisions/` with a `Supersedes:` line.

## Checks

Run the same gate CI runs before you open a pull request:

```bash
bash scripts/gate.sh   # unit tests, the 40 offline guest scenarios, type check, production build
npm run e2e            # browser tests, after a build
```

## Commits and pull requests

- One logical change per commit, with a message that says what changed and why, in English.
- Never commit secrets, `.env` files, the `state/` folder, database files or real phone numbers. Use the fictional data in
  `config/` and `tests/`.
- Fill in the pull request template; link the issue it closes.

## Conduct

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
