// The walkthrough's state machine, on a fixture of its own, plus the shape of data/demo.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { idle, outcome, reached, reduce, simAt, simElapsed } from "../lib/machine.ts";

const asks = { steps: ["asked", "sent", "decided", "told"], ending: "approved" };
const silent = { steps: ["asked", "sent", "held"], ending: "open" };
const timings = Object.fromEntries(["asked", "sent", "decided", "told", "held"].map((id, i) => [id, { ms: 1, simSeconds: i + 1 }]));
const play = (path, ...actions) => actions.reduce((s, a) => reduce(s, typeof a === "string" ? { type: a } : a, path), idle);
const decide = (decision) => ({ type: "decide", decision });

test("a decision counts only while the manager is being asked", () => {
  const early = play(asks, "play", decide("declined"));
  assert.equal(early.step, 0);
  assert.equal(early.decision, "approved");
  const late = play(asks, "play", "tick", "tick", decide("declined"), "tick");
  assert.equal(outcome(late, asks), "declined");
  assert.equal(outcome(reduce(late, decide("approved"), asks), asks), "declined", "a settled request cannot be decided twice");
});

test("playing again forgets the last decision", () => {
  const again = play(asks, "play", "tick", "tick", decide("declined"), "tick", "play", "tick", "tick", "tick", "tick");
  assert.equal(outcome(again, asks), "approved");
});

test("an unanswered request ends on its last step and stays open", () => {
  const end = play(silent, "finish");
  assert.equal(outcome(end, silent), "open");
  assert.equal(end.step, silent.steps.length - 1);
  assert.ok(reached(end, silent, "held"));
  assert.ok(!reached(end, silent, "decided"));
  assert.equal(simElapsed(end, silent, timings), simAt(silent, "held", timings));
});

test("manual steps stop the timer until Play", () => {
  const walked = play(asks, "next", "next");
  assert.equal(walked.auto, false);
  assert.equal(reduce(walked, { type: "tick" }, asks).step, walked.step);
});

test("demo.json: every story is complete", () => {
  const json = (file) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"));
  const demo = json("data/demo.json");
  const en = json("messages/en.json");
  assert.ok(demo.scenarios.some((s) => s.id === demo.hero.scenario));
  assert.deepEqual(new Set(demo.scenarios.map((s) => s.ending)), new Set(["approved", "auto", "open"]));
  for (const s of demo.scenarios) {
    for (const id of s.steps) {
      assert.ok(demo.steps[id]?.ms > 0, `${s.id}: timing for ${id}`);
      assert.ok(en.steps[id]?.label && en.stage.caption[id], `${s.id}: words for ${id}`);
    }
    for (const result of s.ending === "approved" ? ["approved", "declined"] : [s.ending]) {
      assert.ok(s.reply[result], `${s.id}: reply for ${result}`);
      assert.ok(en.stamp[result] && en.try[result] && en.try[`${result}Lead`], `words for ${result}`);
    }
    if (s.steps.includes("sent")) for (const field of ["asks", "tried", "policy", "suggested"]) assert.ok(s.card?.[field], `${s.id}: card.${field}`);
  }
  for (const row of demo.build) assert.ok(en.build[row.id] && en.build[`${row.id}Note`] && en.build[row.state], `build row ${row.id}`);
  for (const id of demo.faq) assert.ok(en.faq[id] && en.faq[`${id}A`], `faq ${id}`);
  for (const hop of demo.route) assert.ok(en.route[hop.id] && en.route[hop.from] && en.route[hop.to] && hop.from !== hop.to, `route ${hop.id}`);
  const fields = Object.keys(json("config/nod.json").kipps.contacts.fields);
  assert.deepEqual(Object.keys(demo.contact).filter((k) => k !== "tag"), fields, "the drawn contact has the fields the server writes");
});

test("no page calls the product unfinished", () => {
  for (const file of ["en", "ms"]) {
    const text = readFileSync(new URL(`../messages/${file}.json`, import.meta.url), "utf8");
    assert.doesNotMatch(text, /work in progress|not built yet|masih dibina|belum dibina|build week/i, file);
  }
});

// A guest is answered in the language and script they wrote in, never in English by default (X10).
test("demo.json: every guest-facing line is in the guest's own language and script", () => {
  const demo = JSON.parse(readFileSync(new URL("../data/demo.json", import.meta.url), "utf8"));
  const scripts = {
    hi: /^[\u0900-\u097F\d\s.,:;!?'"-]+$/u,
    ta: /^[\u0B80-\u0BFF\d\s.,:;!?'"-]+$/u,
    "hi-Latn": /^[A-Za-z\d\s.,:;!?'"₹-]+$/,
  };
  // words only Hinglish or Malay uses: an English reply on these languages has none of them
  const marks = { "hi-Latn": /\b(hai|hain|kar|ka|ki|ko|ne|aap|nahi|mein)\b/, ms: /\b(anda|bilik|tiada|pengurus|ada|yang)\b/ };
  const lines = (lang, v) => [v.ask, v.ack, ...Object.values(v.reply ?? {})].filter(Boolean).map((text) => [lang, text]);
  const all = demo.scenarios.flatMap((s) => [...lines(s.lang, s), ...(s.variants ?? []).flatMap((v) => lines(v.lang, v))]);
  const variants = demo.scenarios.flatMap((s) => s.variants ?? []);
  for (const lang of ["hi-Latn", "hi", "ta", "ms"]) assert.ok(variants.some((v) => v.lang === lang), `a /try variant in ${lang}`);
  for (const [lang, text] of all) {
    if (scripts[lang]) assert.match(text, scripts[lang], `${lang} in its own script: ${text}`);
    if (marks[lang]) assert.match(text, marks[lang], `${lang}, not English: ${text}`);
  }
  for (const s of demo.scenarios) for (const v of s.variants ?? []) for (const k of Object.keys(s.reply)) assert.ok((v.reply ?? s.reply)[k], `${s.id}/${v.lang}: reply for ${k}`);
});
