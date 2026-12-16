#!/usr/bin/env bash
# The checks every change must pass, in the order that fails fastest. CI and a laptop run the same file.
set -euo pipefail
cd "$(dirname "$0")/.."
export NEXT_TELEMETRY_DISABLED=1
npm test            # node --test (static floor) + vitest run (unit tests in tests/unit)
npm run suite       # the 40 offline guest scenarios (tests/scenarios): every one must pass
npm run typecheck
npm run build
echo "gate: all green"
