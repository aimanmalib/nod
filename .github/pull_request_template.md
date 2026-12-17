## What changes and why

<!-- One or two sentences. Link the issue: "Closes #12". -->

## How it was checked

- [ ] `bash scripts/gate.sh` passes (unit tests, 40 offline scenarios, type check, build)
- [ ] A bug fix comes with a test that fails without it
- [ ] Browser tests (`npm run e2e`) pass, if a page changed

## Checklist

- [ ] Values that may change live in `config/`, `messages/` or `data/`, not in code
- [ ] New interface text has English and Malay versions
- [ ] No secrets, `.env` files, `state/`, database files or real phone numbers
- [ ] A decision that changes an earlier one has a record in `docs/decisions/`
- [ ] `CHANGELOG.md` updated under Unreleased
