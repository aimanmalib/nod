import { spawnSync } from "node:child_process";
import { describe, expect, test } from "vitest";

// D89: `live:read --tag <name>` writes evidence/live/<YYYYMMDD>-<name>.json so a short re-run never overwrites the full run of
// the same day. The tag becomes part of a file name, so only a-z, 0-9 and - are taken, before anything is read.

const script = new URL("../../scripts/live-run-read.mjs", import.meta.url).pathname;
const run = (...args: string[]) =>
  spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", script, ...args], { encoding: "utf8" });

describe("live:read --tag", () => {
  test.each(["../x", "Rerun", "a/b", "", "x".repeat(21)])("refuses %j before reading anything", (tag) => {
    const r = run("--since", "2026-12-20T02:13:29Z", "--tag", tag);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("--tag takes 1-20 of a-z, 0-9 and -");
  });

  test("takes rerun and goes on to the next check", () => {
    const r = run("--since", "2026-12-20T02:13:29Z", "--tag", "rerun");
    expect(r.status).toBe(2);
    expect(r.stderr).not.toContain("--tag");
    expect(r.stderr).toContain("--db");
  });
});
