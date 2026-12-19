// The demo video cut (video/index.tmpl + video/filem.json) stays inside its target length, every scene has its narration line,
// and the numbers drawn on the stat cards are the numbers in evidence/ (approved templates, the newest offline suite run).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const film = JSON.parse(readFileSync("video/filem.json", "utf8"));
const script = JSON.parse(readFileSync("video/skrip.json", "utf8"));
const tmpl = readFileSync("video/index.tmpl", "utf8");
const cfg = JSON.parse(readFileSync("config/submission.json", "utf8"));
const video = cfg.files.find((f) => f.id === "video");

test("the cut is no longer than the target length", () => {
  assert.ok(video.target_seconds <= video.max_seconds);
  assert.ok(film.tempoh <= video.target_seconds, `${film.tempoh} s > ${video.target_seconds} s`);
});

test("scenes, narration lines and start times line up", () => {
  const scenes = [...tmpl.matchAll(/<div id="s-([\w]+)" class="clip scene[^"]*" data-start="([\d.]+)" data-duration="([\d.]+)"/g)];
  const lines = film.suara.map((s) => s.id);
  assert.deepEqual(scenes.map((m) => m[1]), lines);
  assert.deepEqual(script.baris.map((b) => b.id), lines);
  let end = 0;
  for (const [, id, start, dur] of scenes) {
    assert.ok(Math.abs(Number(start) - end) < 0.02, `${id} starts at ${start}, previous scene ends at ${end}`);
    end = Number(start) + Number(dur);
  }
  assert.ok(Math.abs(end - film.tempoh) < 0.02, `scenes end at ${end}, film is ${film.tempoh}`);
});

const cardNumber = (id) => Number(tmpl.match(new RegExp(`<span id="${id}">(\\d+)</span>`))[1]);
const tweenTo = (id) => Number(tmpl.match(new RegExp(`"#${id}",\\{innerText:0\\},\\{innerText:(\\d+)`))[1]);

test("the template card counts the templates Meta approved", () => {
  const ev = JSON.parse(readFileSync("evidence/templates.json", "utf8"));
  const approved = ev.templates.filter((t) => t.status === "APPROVED").map((t) => t.name);
  assert.equal(cardNumber("templat-n"), approved.length);
  assert.equal(tweenTo("templat-n"), approved.length);
  const names = tmpl.match(/<div id="templat-names"[^>]*>(.*?)<\/div>/)[1].match(/<span>([\w]+)<\/span>/g).map((s) => s.slice(6, -7));
  assert.deepEqual([...names].sort(), [...approved].sort());
});

test("the suite card shows the newest offline suite run", () => {
  const runs = readdirSync("evidence/suite").filter((f) => /^offline-\d+\.json$/.test(f)).sort();
  const run = JSON.parse(readFileSync(`evidence/suite/${runs.at(-1)}`, "utf8"));
  assert.equal(run.passed, run.total);
  assert.equal(cardNumber("suite-n"), run.total);
  assert.equal(tweenTo("suite-n"), run.total);
  assert.match(tmpl, new RegExp(`<span class="per">/ ${run.total}</span>`));
});
