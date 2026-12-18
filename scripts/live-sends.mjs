// npm run live:sends -- <time log> [--since <ISO start of the run>] > evidence/live/<YYYYMMDD>-sends.json
// Turns the guest side's time log (lines `<ISO> <id> hantar|balas …`) into the send log that `live:read --sends` takes: the first
// `hantar` time of each planned id (lr-NN, vn-NN) at or after --since, ids and UTC times only (src/live/sends.ts). The result is
// checked against config/live-run.json; any problem is printed and the exit code is 1.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { parseSends, sendsFromLog } from "../src/live/sends.ts";

const { values: a, positionals } = parseArgs({ allowPositionals: true, options: { since: { type: "string" } } });
const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};
if (positionals.length !== 1) fail("usage: npm run live:sends -- <time log> [--since <ISO>]");
const plan = JSON.parse(readFileSync(new URL("../config/live-run.json", import.meta.url), "utf8"));
try {
  const sends = sendsFromLog(readFileSync(positionals[0], "utf8"), a.since);
  if (!sends.length) fail(`send log: no "hantar" line for a planned id${a.since ? ` at or after ${a.since}` : ""}`);
  process.stdout.write(JSON.stringify({ sends: parseSends({ sends }, plan) }, null, 2) + "\n");
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
}
