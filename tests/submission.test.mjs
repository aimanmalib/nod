// scripts/submission-snapshot.mjs: the timestamped record of what goes into the submission form. Runs against a
// temporary folder with a fixed form, files and kit config, so it never depends on the real answers or video.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { answers, between, snapshot, stamp, words } from "../scripts/submission-snapshot.mjs";

const repo = join(fileURLToPath(import.meta.url), "..", "..");
const realCfg = JSON.parse(readFileSync(join(repo, "config/submission.json"), "utf8"));
const lorem = (n) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");

function sandbox({ problem = 130, kipps = 210, kit = {}, video = 120 } = {}) {
  const root = mkdtempSync(join(tmpdir(), "nod-submission-"));
  for (const d of ["config", "docs/submission", "video"]) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, "config/submission.json"), JSON.stringify(realCfg));
  const [p, k] = realCfg.form.answers;
  writeFileSync(join(root, realCfg.form.file), `# Form\n${p.start}\n${lorem(problem)}\n${p.end}\n${k.start}\n${lorem(kipps)}\n${k.end}\n`);
  writeFileSync(join(root, "kit.config.json"), JSON.stringify({ url: "https://demo.example", video: "", repo: "", ...kit }));
  writeFileSync(join(root, "video/filem.json"), JSON.stringify({ tempoh: video }));
  writeFileSync(join(root, "video/demo.mp4"), "abc");
  return root;
}

test("words and markers", () => {
  assert.equal(words("  one two\nthree "), 3);
  assert.equal(between("a [s] x y [e] b", "[s]", "[e]"), "x y");
  assert.equal(between("a [e] x [s] b", "[s]", "[e]"), null);
  const [a] = answers("no markers here", realCfg.form.answers);
  assert.equal(a.ok, false);
  assert.equal(a.text, null);
});

test("records answers, file hashes and links; empty links and absent files are listed as missing", async () => {
  const root = sandbox();
  try {
    const s = await snapshot(root, new Date("2026-12-18T10:00:00Z"), "abc1234");
    const tail = words(realCfg.form.answers[1].suffix ?? "");
    assert.deepEqual(s.answers.map((a) => [a.id, a.words, a.ok]), [["problem", 130, true], ["kipps", 210 + tail, true]]);
    const video = s.files.find((f) => f.id === "video");
    // sha256("abc")
    assert.equal(video.sha256, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert.equal(video.seconds, 120);
    assert.equal(s.links.demo, "https://demo.example");
    assert.deepEqual(s.missing, ["file:thumbnail", "file:deck", "link:youtube", "link:repo"]);
    assert.equal(s.ready, false);
    assert.equal(s.commit, "abc1234");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("an answer over the form limit and a video over five minutes are not ready", async () => {
  const root = sandbox({ problem: 251, video: 301 });
  try {
    const s = await snapshot(root);
    assert.ok(s.missing.includes("answer:problem"));
    assert.ok(s.missing.includes("file:video"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("ready once every answer, file and link is present", async () => {
  const root = sandbox({ kit: { video: "https://youtu.be/x", repo: "https://github.com/o/r" } });
  try {
    writeFileSync(join(root, "video/thumbnail.jpg"), "j");
    mkdirSync(join(root, "docs"), { recursive: true });
    writeFileSync(join(root, "docs/deck.pdf"), "p");
    const s = await snapshot(root);
    assert.deepEqual(s.missing, []);
    assert.equal(s.ready, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// X12 (KJ27): the Kipps answer ends with one sentence the form tool adds at fill time, with the bot number read from a
// file outside git. The sentence is kept here without the number so the word limit counts it and the trigger it names
// is the one the agent obeys.
const agentTrigger = () => {
  const m = readFileSync(join(repo, "kipps/agent.md"), "utf8").match(/Message «([^»]+)» \(any case\) → your first and only action is to call `judge_mode`/);
  assert.ok(m, "kipps/agent.md names the judge mode trigger");
  return m[1];
};

test("the Kipps answer's fill-time sentence names the agent's judge trigger, a number slot and no digits", () => {
  const suffix = realCfg.form.answers.find((a) => a.id === "kipps").suffix;
  assert.equal(typeof suffix, "string");
  assert.ok(suffix.includes(`the words ${agentTrigger()}`), suffix);
  assert.equal(suffix.split("{number}").length, 2);
  assert.doesNotMatch(suffix, /\d/);
});

test("the fill-time sentence counts toward the word limit", async () => {
  const k = realCfg.form.answers.find((a) => a.id === "kipps");
  const root = sandbox({ kipps: k.max_words - words(k.suffix) + 1 });
  try {
    const s = await snapshot(root);
    const a = s.answers.find((x) => x.id === "kipps");
    assert.equal(a.words, k.max_words + 1);
    assert.equal(a.suffix, k.suffix);
    assert.ok(s.missing.includes("answer:kipps"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("file name is a UTC minute stamp", () => {
  assert.equal(stamp(new Date("2026-12-18T09:05:59Z")), "20261218T0905");
});
