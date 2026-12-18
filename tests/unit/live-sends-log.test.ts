import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { sendsFromLog } from "@/src/live/sends";

// LK1 of the second live run: the guest side's time log (`<ISO> <id> hantar|balas …`) becomes the send log of `live:read --sends`
// through `npm run live:sends`, not by hand. Fictional log, fictional times.

const LOG = [
  "2026-12-17T08:00:00Z lr-01 hantar old run",
  "2026-12-18T10:00:00Z lr-01 hantar",
  "2026-12-18T10:00:09Z lr-01 balas 9.0s",
  "not a line at all",
  "2026-12-18T10:01:30Z lr-02 hantar",
  "2026-12-18T10:01:45Z lr-02 hantar resent",
  "2026-12-18T10:02:00 lr-03 hantar no zone",
  "2026-12-18T10:03:00Z lr-3 hantar bad id",
  "2026-12-18T10:03:30Z xx-03 hantar other id",
  "2026-12-18T10:04:00Z lr-03 balas only a reply",
  "2026-12-18T10:05:00Z vn-01 hantar",
  "2026-12-18T10:04:30+00:00 lr-03 hantar",
  "",
].join("\n");

describe("sendsFromLog", () => {
  test("first hantar time per id from --since on, sorted, balas and broken lines ignored", () => {
    expect(sendsFromLog(LOG, "2026-12-18T09:00:00Z")).toEqual([
      { id: "lr-01", at: "2026-12-18T10:00:00.000Z" },
      { id: "lr-02", at: "2026-12-18T10:01:30.000Z" },
      { id: "lr-03", at: "2026-12-18T10:04:30.000Z" },
      { id: "vn-01", at: "2026-12-18T10:05:00.000Z" },
    ]);
  });

  test("without --since an older run's line is the first one", () => {
    expect(sendsFromLog(LOG)[0]).toEqual({ id: "lr-01", at: "2026-12-17T08:00:00.000Z" });
  });

  test("a bad --since is an error, not an empty log", () => {
    expect(() => sendsFromLog(LOG, "yesterday")).toThrow(/not a time/);
  });
});

describe("npm run live:sends", () => {
  const dir = mkdtempSync(join(tmpdir(), "nod-sends-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const run = (log: string, ...args: string[]) => {
    const file = join(dir, `log-${Math.random().toString(36).slice(2)}.log`);
    writeFileSync(file, log);
    const script = new URL("../../scripts/live-sends.mjs", import.meta.url).pathname;
    return spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", script, file, ...args], { encoding: "utf8" });
  };

  test("prints { sends } checked against the plan, exit 0", () => {
    const r = run(LOG, "--since", "2026-12-18T09:00:00Z");
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).sends.map((s: { id: string }) => s.id)).toEqual(["lr-01", "lr-02", "lr-03", "vn-01"]);
  });

  test("an id the plan does not have is named, exit 1", () => {
    const r = run("2026-12-18T10:00:00Z lr-99 hantar\n");
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/unknown id "lr-99"/);
  });

  test("no send after --since, exit 1", () => {
    const r = run(LOG, "--since", "2026-12-19T00:00:00Z");
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/no "hantar" line/);
  });
});
