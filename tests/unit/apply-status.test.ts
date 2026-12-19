import { expect, test } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { applyStatus, compareFunctions, compareTemplates, NOT_SUBMITTED } from "@/src/kipps/apply-status";
import { settings } from "@/src/config/load";

const want = [
  { name: "nod_csat_en", language: "en", category: "UTILITY" },
  { name: "nod_csat_hi", language: "hi", category: "UTILITY" },
];
const rules = [
  { label: "Assign to Human Agent", pattern: "^assign_to_human" },
  { label: "Tag Contact", pattern: "^tag_" },
];

test("templates not in the live list are NOT_SUBMITTED; states are upper-cased; locale suffixes match", () => {
  const { rows, unknown } = compareTemplates(want, [
    { name: "nod_csat_en", language: "en_US", status: "pending" },
    { name: "hello_world", language: "en_US", status: "APPROVED" },
  ]);
  expect(rows.map((r) => r.status)).toEqual(["PENDING", NOT_SUBMITTED]);
  expect(unknown).toEqual(["hello_world"]);
});

test("a template with the right name in another language does not count", () => {
  const { rows } = compareTemplates(want, [{ name: "nod_csat_hi", language: "en", status: "APPROVED" }]);
  expect(rows[1].status).toBe(NOT_SUBMITTED);
});

test("only names, languages, categories and states leave the comparison", () => {
  const secret = ["tok", "en-", "abc"].join("");
  const { rows } = compareTemplates(want, [{ name: "nod_csat_en", language: "en", status: "APPROVED", access_token: secret, id: 7 }]);
  expect(JSON.stringify(rows)).not.toContain(secret);
  expect(Object.keys(rows[0]).sort()).toEqual(["category", "language", "live_category", "live_language", "name", "status"]);
});

test("each row records the language code and category Meta holds; a category Meta changed is listed (KJ11)", () => {
  const live = [
    { name: "nod_csat_en", language: "en_US", category: "marketing", status: "APPROVED" },
    { name: "nod_csat_hi", language: "hi", category: "UTILITY", status: "PENDING" },
  ];
  const s = applyStatus({ templates: want, functions: [], builtIn: [] }, { templates: live, functionNames: [] });
  expect(s.templates.map((r) => [r.live_language, r.live_category])).toEqual([["en_us", "MARKETING"], ["hi", "UTILITY"]]);
  expect(s.templates_recategorised).toEqual(["nod_csat_en"]);
  const none = applyStatus({ templates: want, functions: [], builtIn: [] }, { templates: [], functionNames: [] });
  expect(none.templates.every((r) => r.live_language === null && r.live_category === null)).toBe(true);
  expect(none.templates_recategorised).toEqual([]);
});

test("functions: missing ones are named; built-ins are found by pattern", () => {
  const f = compareFunctions(["lookup_booking", "record_csat"], ["lookup_booking", "assign_to_human_agent", "enrich_with_rag_x"], rules);
  expect(f.missing).toEqual(["record_csat"]);
  expect(f.built_in).toEqual([
    { label: "Assign to Human Agent", present: true, names: ["assign_to_human_agent"] },
    { label: "Tag Contact", present: false, names: [] },
  ]);
});

test("ready for the live test only when every template is approved and every function and built-in is there", () => {
  const expected = { templates: want, functions: ["lookup_booking"], builtIn: rules };
  const all = ["lookup_booking", "assign_to_human_agent", "tag_room_move_approved"];
  const approved = want.map((t) => ({ ...t, status: "APPROVED" }));
  expect(applyStatus(expected, { templates: approved, functionNames: all }).ready_for_live_test).toBe(true);
  const one = applyStatus(expected, { templates: [approved[0]], functionNames: all });
  expect([one.templates_submitted, one.templates_approved, one.ready_for_live_test]).toEqual([1, 1, false]);
  expect(applyStatus(expected, { templates: approved, functionNames: all.slice(0, 2) }).ready_for_live_test).toBe(false);
});

test("the committed reading covers every template file and every ungated function", () => {
  const reading = JSON.parse(readFileSync("evidence/templates.json", "utf8"));
  // Drafts (`submittable: false`) are kept in kipps/ but never submitted, so the reading leaves them out (KJ11).
  const files = readdirSync("kipps/templates")
    .filter((f) => f.endsWith(".json") && JSON.parse(readFileSync(`kipps/templates/${f}`, "utf8")).submittable !== false)
    .map((f) => f.replace(/\.json$/, ""))
    .sort();
  expect(reading.templates.map((t: { name: string }) => t.name).sort()).toEqual(files);
  const fns = JSON.parse(readFileSync("kipps/functions.json", "utf8")).functions.filter((f: { gate: unknown }) => f.gate === null);
  expect([...reading.functions_present, ...reading.functions_missing].sort()).toEqual(fns.map((f: { name: string }) => f.name).sort());
  expect(reading.built_in.map((b: { label: string }) => b.label)).toEqual(settings.nod.kipps.built_in.map((b) => b.label));
  expect(JSON.stringify(reading)).not.toMatch(/\d{8,}|https?:\/\//);
  // KJ11: a template Meta filed under another category is replaced by a new name the same day, so the committed reading
  // never shows a template the server still sends as recategorised.
  expect(reading.templates_recategorised).toEqual([]);
});

test("no doc says a function is missing from the live agent once the committed reading has it", () => {
  const present: string[] = JSON.parse(readFileSync("evidence/templates.json", "utf8")).functions_present;
  const missing = /not (yet )?on the live agent/i;
  for (const doc of ["README.md", "docs/LIMITS.md", "docs/submission/FORM.md"]) {
    // One bullet or paragraph at a time: the function name and the claim are often lines apart.
    for (const block of readFileSync(doc, "utf8").split(/\n(?=\s*- |#|\n)/)) {
      if (!missing.test(block)) continue;
      expect(present.filter((name) => block.includes(name)), `${doc}: ${block.slice(0, 80)}`).toEqual([]);
    }
  }
});

test("no doc says the flow's reminder template is unapproved once the committed reading approves it", () => {
  const reading = JSON.parse(readFileSync("evidence/templates.json", "utf8"));
  const status = new Map<string, string>(reading.templates.map((t: { name: string; status: string }) => [t.name, t.status]));
  const flows = readdirSync("kipps/flows").filter((f) => f.endsWith(".json"));
  const names = flows.flatMap((f) => [...readFileSync(`kipps/flows/${f}`, "utf8").matchAll(/"templateName":\s*"([^"]+)"/g)].map((m) => m[1]));
  expect(names.length).toBeGreaterThan(0);
  const approved = names.every((n) => status.get(n) === "APPROVED");
  const unapproved = /(not|n't) (yet )?approved|approved yet|awaiting approval/i;
  for (const doc of ["README.md", "docs/LIMITS.md", "docs/submission/FORM.md"]) {
    for (const block of readFileSync(doc, "utf8").split(/\n(?=\s*- |#|\n)/)) {
      const aboutFlow = /reminder template/i.test(block) || names.some((n) => block.includes(n));
      if (approved && aboutFlow) expect(unapproved.test(block), `${doc}: ${block.slice(0, 80)}`).toBe(false);
    }
  }
});

test("every public count of the agent's functions equals the committed reading, and the pictures name each one", () => {
  const present: string[] = JSON.parse(readFileSync("evidence/templates.json", "utf8")).functions_present;
  const words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
  const ms = ["sifar", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "lapan", "sembilan", "sepuluh", "sebelas", "dua belas"];
  const asNumber = (w: string, list: string[]) => (/^\d+$/.test(w) ? Number(w) : list.indexOf(w.toLowerCase()));
  const counts: [string, number][] = [];
  for (const doc of ["README.md", "docs/submission/FORM.md", "docs/PRESENTATION.md", "deck/kandungan.json"]) {
    for (const m of readFileSync(doc, "utf8").matchAll(/\b(\w+) API functions\b|\bAll (\w+) on the live agent\b/gi)) counts.push([`${doc}: ${m[0]}`, asNumber(m[1] ?? m[2], words)]);
  }
  const en = JSON.parse(readFileSync("messages/en.json", "utf8")).build.functionsNote.match(/^(\w+) functions are set on the agent/);
  const my = JSON.parse(readFileSync("messages/ms.json", "utf8")).build.functionsNote.match(/^(\w+) fungsi dipasang/);
  counts.push(["messages/en.json build.functionsNote", asNumber(en[1], words)], ["messages/ms.json build.functionsNote", asNumber(my[1], ms)]);
  expect(counts.length).toBeGreaterThanOrEqual(7);
  for (const [where, n] of counts) expect(n, where).toBe(present.length);
  // The README's Kipps table and the architecture picture list the functions by name.
  const readmeRow = readFileSync("README.md", "utf8").split("\n").find((l) => l.startsWith("| API Functions |") && l.includes("live agent"))!;
  const svg = readFileSync("docs/img/architecture.svg", "utf8");
  for (const name of present) {
    expect(readmeRow, `README row lacks ${name}`).toContain(`\`${name}\``);
    expect(svg, `architecture.svg lacks ${name}`).toContain(`>${name}<`);
  }
});
