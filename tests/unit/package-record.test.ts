import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { config } from "@/lib/config";

type Row = { at: string; balance?: number | null };
const { readings } = JSON.parse(readFileSync("evidence/credits.json", "utf8")) as { readings: Row[] };
const known = readings.filter((r): r is Row & { balance: number } => typeof r.balance === "number");

test("wallet readings run forward in time and never rise: nobody tops up", () => {
  expect(known.length).toBeGreaterThan(1);
  for (let i = 1; i < readings.length; i++) expect(Date.parse(readings[i].at), readings[i].at).toBeGreaterThanOrEqual(Date.parse(readings[i - 1].at));
  for (let i = 1; i < known.length; i++) expect(known[i].balance, known[i].at).toBeLessThanOrEqual(known[i - 1].balance);
});

test("the last wallet reading is not older than the newest live evidence", () => {
  const days = readdirSync("evidence/live").flatMap((f) => f.match(/(?<!\d)20\d{6}(?!\d)/)?.[0] ?? []);
  expect(days.length).toBeGreaterThan(0);
  const newest = days.sort().at(-1)!;
  expect(known.at(-1)!.at.slice(0, 10).replaceAll("-", "") >= newest, `evidence of ${newest} without a wallet reading`).toBe(true);
});

test("the proposed repository topics are ones GitHub accepts", () => {
  expect(config.topics.length).toBeGreaterThanOrEqual(3);
  expect(config.topics.length).toBeLessThanOrEqual(20);
  expect(new Set(config.topics).size).toBe(config.topics.length);
  for (const t of config.topics) expect(t).toMatch(/^[a-z0-9][a-z0-9-]{0,49}$/);
});
