# D-N05. Credit budget in config, with a fixed judge reserve

Status: accepted, 16 December 2026.

## Context

Kipps rejects calls with HTTP 402 "Insufficient credits" when the wallet is empty. Judges test after the build week ends.

## Decision

`config/budget.json` splits the credits by use and keeps a judge reserve of at least 300 credits, locked until the results. A guard stops live tests, live development and web chat when the balance reaches the reserve plus a margin; judge mode on WhatsApp keeps working.

## Consequences

Every wallet reading is recorded. Topping up is never automatic.

## Undo

Raise or lower the numbers in the file.
