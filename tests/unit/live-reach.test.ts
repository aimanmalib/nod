import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { runFunction } from "@/src/kipps/functions";
import { functionReach, reachRows } from "@/src/live/reach";
import { deskCtx, PRIMARY } from "./kipps-fixture";

// W3e attempt 3 (D76): Kipps showed «manager_inbox Failed» and the server had no row for it. The reader lists every ungated
// function of kipps/functions.json with its recorded calls before a cut-off, so a function that never reached the server shows.

const expected = (JSON.parse(readFileSync(new URL("../../kipps/functions.json", import.meta.url), "utf8")) as { functions: { name: string; gate: string | null }[] }).functions
  .filter((f) => f.gate === null)
  .map((f) => f.name);

describe("function reach (live:reach)", () => {
  test("a function the desk ran is reached; the others are listed as never reached, in the file's order", async () => {
    const d = deskCtx();
    await runFunction(d.ctx, "manager_inbox", { phone: PRIMARY.phone });
    await runFunction(d.ctx, "check_status", {});
    const r = functionReach(expected, reachRows(d.ctx.db, "2100-01-01T00:00:00.000Z"));
    expect(r.functions.map((f) => f.fn)).toEqual(expected);
    expect(r.reached).toEqual(expected.filter((n) => n === "manager_inbox" || n === "check_status"));
    expect(r.never_reached).toEqual(expected.filter((n) => !r.reached.includes(n)));
    const inbox = r.functions.find((f) => f.fn === "manager_inbox")!;
    expect(inbox.calls).toBe(1);
    expect(inbox.statuses).toEqual([200]);
    expect(r.functions.find((f) => f.fn === "check_status")!.statuses).toEqual([400]);
  });

  test("calls at or after the cut-off are left out (a diagnostic call made after the attempt does not count)", async () => {
    const d = deskCtx();
    await runFunction(d.ctx, "manager_inbox", {});
    const at = (reachRows(d.ctx.db, "2100-01-01T00:00:00.000Z")[0] as { at: string }).at;
    expect(functionReach(expected, reachRows(d.ctx.db, at)).never_reached).toContain("manager_inbox");
    expect(functionReach(expected, reachRows(d.ctx.db, "2100-01-01T00:00:00.000Z")).reached).toEqual(["manager_inbox"]);
  });

  test("rows for names not in kipps/functions.json are ignored", () => {
    const r = functionReach(["a"], [{ fn: "zzz", at: "2026-12-19T00:00:00.000Z", status: 200 }]);
    expect(r).toEqual({
      functions: [{ fn: "a", calls: 0, first_at: null, last_at: null, statuses: [] }],
      last_chat_call: null,
      reached: [],
      never_reached: ["a"],
    });
  });

  test("the last call from a chat is the last one that carried a number; probes without one do not move it (X1)", async () => {
    const d = deskCtx();
    await runFunction(d.ctx, "manager_inbox", { phone: PRIMARY.phone });
    await runFunction(d.ctx, "check_status", {});
    const rows = reachRows(d.ctx.db, "2100-01-01T00:00:00.000Z");
    expect(rows.map((x) => x.sender === "none")).toEqual([false, true]);
    const r = functionReach(expected, rows);
    expect(r.last_chat_call).toEqual({ fn: "manager_inbox", at: rows[0].at, status: 200 });
    expect(functionReach(expected, rows.slice(1)).last_chat_call).toBeNull();
  });
});
