// kipps/ is what the Kipps dashboard is given (PRD §5.2, §5.4): it must match config/ and the functions the server answers.
//  1. kipps/knowledge + kipps/templates are exactly what `npm run kipps:kb` builds from config/ (same bytes).
//  2. agent.md carries the ten numbered rules; functions.json types match config/escalation.json; served functions exist.
//  3. Templates follow the WhatsApp limits the card relies on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "../scripts/kipps-kb.mjs";

const root = join(fileURLToPath(import.meta.url), "..", "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const json = (p) => JSON.parse(read(p));

test("kipps:kb output is committed and up to date", () => {
  const files = build();
  assert.ok(files["kipps/knowledge/udaipur.md"], "udaipur knowledge is built");
  for (const [path, text] of Object.entries(files)) assert.equal(read(path), text, `${path} differs: run npm run kipps:kb`);
  assert.deepEqual(build(), files, "two builds give the same bytes");
  const onDisk = readdirSync(join(root, "kipps/templates")).map((f) => `kipps/templates/${f}`);
  for (const f of onDisk) assert.ok(f in files, `${f} is not built from config (stale file)`);
});

test("knowledge carries the emergency lines and every FAQ answer", () => {
  const p = json("config/property.udaipur.json");
  const kb = read("kipps/knowledge/udaipur.md");
  assert.ok(kb.includes(p.emergency.national_line) && kb.includes(p.emergency.front_desk));
  for (const f of p.faq) assert.ok(kb.includes(f.answer_en), f.topic);
  assert.match(kb, /fictional/);
});

test("agent.md has rules 1 to 10, each naming the functions it needs", () => {
  const agent = read("kipps/agent.md");
  const rules = [...agent.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
  assert.deepEqual(rules, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const name of ["lookup_booking", "answer_lookup", "request_action", "judge_mode", "Assign to Human Agent", "auto_done", "eta_min", "message_hint"])
    assert.ok(agent.includes(name), name);
  assert.match(agent, /End Conversation After Inactivity = 1440/);
});

test("functions.json matches the server and config/escalation.json", () => {
  const spec = json("kipps/functions.json");
  const served = [...read("src/kipps/functions/index.ts").matchAll(/^\s+(\w+): \w+,$/gm)].map((m) => m[1]);
  const ungated = spec.functions.filter((f) => f.gate === null).map((f) => f.name);
  assert.deepEqual(ungated.sort(), [...served].sort(), "every ungated function is served, and only those");
  const gated = [...read("src/kipps/functions/index.ts").matchAll(/GATED: Record<string, Fn> = \{([^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/(\w+):/g)].map((x) => x[1]));
  assert.deepEqual(gated, ["voice_decision"], "the gated functions served are the voice decision only");
  for (const g of gated) assert.equal(spec.functions.find((f) => f.name === g)?.gate, "G-v", g);
  assert.equal(spec.functions.length, 8);
  const types = json("config/escalation.json").types;
  const ra = spec.functions.find((f) => f.name === "request_action");
  assert.deepEqual(ra.parameters.find((p) => p.name === "type").enum, Object.keys(types));
  const details = ra.parameters.find((p) => p.name === "details").description;
  for (const [type, t] of Object.entries(types)) for (const f of t.required) if (f !== "booking_code") assert.ok(details.includes(f), `${type}.${f}`);
  assert.ok(!/[0-9a-f]{32}/i.test(read("kipps/functions.json")), "no secret in the file");
});

test("templates: UTILITY, numbered parameters, no variable at either end, card ≤ max_words, buttons ≤ 20 characters", () => {
  const nod = json("config/nod.json");
  for (const f of readdirSync(join(root, "kipps/templates"))) {
    const t = json(`kipps/templates/${f}`);
    assert.equal(t.category, "UTILITY", f);
    const nums = [...new Set(t.body.match(/\{\{(\d+)\}\}/g))].map((v) => Number(v.slice(2, -2)));
    assert.deepEqual(nums, nums.map((_, i) => i + 1), `${f}: parameters run 1..n in order`);
    assert.equal(t.example.length, t.parameter_count, f);
    assert.ok(!/^\{\{|\}\}[.\s]*$/.test(t.body.trim()), `${f}: body starts or ends with a variable`);
    assert.ok(!/\n/.test(t.body) && t.example.every((e) => !/\n/.test(e)), `${f}: no new lines`);
    for (const b of t.buttons ?? []) assert.ok(b.text.length <= 20, b.text);
  }
  const card = json(`kipps/templates/${nod.card.template}.json`);
  assert.ok(card.body.split(/\s+/).length <= nod.card.max_words);
  assert.equal(json(`kipps/templates/${nod.card.button_template}.json`).buttons.length, nod.card.buttons.length);
});
