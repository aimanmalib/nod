// The demo video cut (video/index.tmpl + video/filem.json) stays inside its target length, every scene has its narration line
// except the scenes filem.json lists as silent (read from the screen), and the numbers drawn on the cards are the numbers in
// evidence/ (the eleventh live try, the newest offline suite run).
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
  const silent = film.senyap ?? [];
  assert.deepEqual(scenes.map((m) => m[1]).filter((id) => !silent.includes(id)), lines);
  for (const id of silent) assert.ok(scenes.some((m) => m[1] === id), `silent scene ${id} is missing`);
  for (const [, id, start, dur] of scenes) {
    const line = film.suara.find((s) => s.id === id);
    if (line) assert.ok(line.mula >= Number(start) && line.mula < Number(start) + Number(dur), `${id} voice starts outside its scene`);
  }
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

test("the live-run card shows the eleventh try as measured", () => {
  const ev = JSON.parse(readFileSync("evidence/live/20261221-w3e11-attempt.json", "utf8"));
  const t = film.teks;
  assert.equal(ev.server.function_calls_status_200, ev.server.function_calls);
  assert.equal(Number(t.bukti_n), ev.server.function_calls);
  assert.equal(tweenTo("bukti-n"), ev.server.function_calls);
  assert.ok(t.bukti_e.includes("evidence/live/20261221-w3e11-attempt.json"));
  const seconds = t.bukti_b.match(/(\d+) s/)[1];
  assert.match(ev.decision, new RegExp(`\\(${seconds} s after the ask\\)`));
  assert.ok(ev.guest_answered, "the card says the guest got the answer, so the evidence must record when");
  assert.match(ev.contact, /stage closed/);
  assert.match(t.bukti_d, /stage closed/);
});

test("the not-live card keeps the limits the evidence still records", () => {
  const ev = JSON.parse(readFileSync("evidence/live/20261221-w3e11-attempt.json", "utf8"));
  assert.match(ev.notice_by_template, /131042/);
  assert.match(film.teks.had_a, /131042/);
  assert.match(ev.contact_read, /not called/);
  assert.doesNotMatch(tmpl, /templat-n|purchase/);
  assert.ok(!script.baris.some((b) => /purchase|reads back only/.test(b.sari)), "narration no longer claims what was not seen live");
});

test("the suite card shows the newest offline suite run", () => {
  const runs = readdirSync("evidence/suite").filter((f) => /^offline-\d+\.json$/.test(f)).sort();
  const run = JSON.parse(readFileSync(`evidence/suite/${runs.at(-1)}`, "utf8"));
  assert.equal(run.passed, run.total);
  assert.equal(cardNumber("suite-n"), run.total);
  assert.equal(tweenTo("suite-n"), run.total);
  assert.match(tmpl, new RegExp(`<span class="per">/ ${run.total}</span>`));
});
