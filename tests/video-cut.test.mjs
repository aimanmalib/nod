// The demo video cut (video/index.tmpl + video/filem.json) stays inside its target length, every scene has its narration line,
// no gap between two lines reaches 3 s, and the numbers, names and rules drawn on the cards are the ones in evidence/ and config/.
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

test("the narration never pauses for 3 seconds, and the film ends soon after the last word", () => {
  let end = 0;
  // The recorded line of the voice test is a sound of its scene, not narration, but it breaks the silence like one.
  const sounds = [...tmpl.matchAll(/<audio id="([\w-]+)"[^>]*data-start="([\d.]+)" data-duration="([\d.]+)"/g)]
    .map((m) => ({ id: m[1], mula: Number(m[2]), tamat: Number(m[2]) + Number(m[3]) }));
  for (const line of [...film.suara, ...sounds].sort((a, b) => a.mula - b.mula)) {
    assert.ok(line.mula >= end, `${line.id} starts before the previous line ends`);
    // The recorded lines fade out up to 0.3 s before they end: 2.82 s on paper was 3.08 s of silence in a render.
    assert.ok(line.mula - end < 2.7, `${(line.mula - end).toFixed(1)} s without voice before ${line.id}`);
    assert.ok(line.tamat > line.mula, line.id);
    end = line.tamat;
  }
  assert.ok(film.tempoh - end < 3, `${(film.tempoh - end).toFixed(1)} s without voice at the end`);
});

const cardNumber = (id) => Number(tmpl.match(new RegExp(`<span id="${id}">(\\d+)</span>`))[1]);
const tweenTo = (id) => Number(tmpl.match(new RegExp(`"#${id}",\\{innerText:0\\},\\{innerText:(\\d+)`))[1]);

test("the live-run card shows the session of 23 December as measured", () => {
  const name = "evidence/live/20261223-judge-first-minutes.json";
  const run = JSON.parse(readFileSync(name, "utf8")).first_minutes;
  const t = film.teks;
  const calls = run.messages.flatMap((m) => m.called).length;
  assert.ok(run.messages.every((m) => m.replied_at), "the card says every call was answered");
  assert.equal(Number(t.bukti_n), calls);
  assert.equal(tweenTo("bukti-n"), calls);
  assert.ok(t.bukti_e.includes(name));
  assert.equal(Number(t.bukti_b.match(/(\d+) s/)[1]), run.seconds_ask_to_approval);
  assert.ok(run.guest_told_it_was_approved && run.guest_had_to_write_again);
  assert.match(t.bukti_c, /asked again and got the answer/);
  assert.equal(Number(t.bukti_d.match(/rating of (\d)/)[1]), run.rating.kipps_contact_csat);
  // The contact beside the card is an older capture, so the card has to give its date.
  const contact = JSON.parse(readFileSync("video/chat.json", "utf8")).crops.find((c) => c.name === "k-contact-after");
  assert.ok(t.bukti_k.includes(`${contact.shows.match(/\((\d+) Dec\)/)[1]} December`));
});

test("the not-live card keeps the limits the evidence still records", () => {
  const ev = JSON.parse(readFileSync("evidence/live/20261221-w3e11-attempt.json", "utf8"));
  assert.match(ev.notice_by_template, /131042/);
  assert.match(film.teks.had_a, /131042/);
  assert.doesNotMatch(tmpl, /purchase/);
  assert.ok(!script.baris.some((b) => /purchase/.test(b.sari)), "narration no longer claims what was not seen live");
});

test("the live-run card shows the run it names, with what went wrong", () => {
  // The figure is spoken, so a newer run needs a new cut; until then the card keeps the date and the file of its own run (D156).
  const name = film.teks.larian_e.match(/evidence\/live\/(\d{8}-rerun20\.json)/)[1];
  assert.ok(film.teks.larian_e.startsWith(`${Number(name.slice(6, 8))} December`));
  const run = JSON.parse(readFileSync(`evidence/live/${name}`, "utf8"));
  const out = JSON.parse(readFileSync(`evidence/live/${name.replace(".json", "-outcomes.json")}`, "utf8")).totals;
  const t = film.teks;
  const first = (s) => Number(s.match(/\d+/)[0]);
  assert.equal(cardNumber("larian-n"), run.functions_correct);
  assert.equal(tweenTo("larian-n"), run.functions_correct);
  assert.match(tmpl, new RegExp(`id="larian-n">\\d+</span><span class="per">/ ${run.sent}</span>`));
  assert.equal(run.escalations.reached_manager, run.escalations.planned);
  assert.equal(first(t.larian_a), run.escalations.reached_manager);
  assert.equal(out.decided, 0);
  assert.match(t.larian_a, /none was decided/);
  assert.deepEqual(t.larian_b.match(/\d+/g).map(Number), [out.wrong_facts.length, out.asked_instead_of_acting.length]);
  assert.equal(first(t.larian_c), out.not_handed_over.length);
  assert.ok(t.larian_e.includes(`evidence/live/${name}`));
  // The spoken figure is a recording: another score needs another line, not another card over the same voice.
  assert.equal(run.functions_correct, 18);
  assert.match(script.baris.find((b) => b.id === "larian3").sari, /^Eighteen of twenty/);
});

test("the three stale frames of the fifth cut are gone", () => {
  assert.doesNotMatch(tmpl, /kipps-flow\.png/, "its picture says the flow cannot start");
  assert.ok(!script.baris.some((b) => /three of the five/.test(b.sari)));
  const log = JSON.parse(readFileSync("video/chat.json", "utf8")).crops.find((c) => c.name === "k-call-log");
  assert.ok(log.box[1] >= 373, "the crop starts below the platform's default first line");
});

test("the rules file on screen is the file, line for line", () => {
  const panel = tmpl.match(/<div class="nama">(config\/[\w.]+)<\/div>([\s\S]*?)<\/div>/);
  const file = readFileSync(panel[1], "utf8").split("\n").map((l) => l.trim().replace(/,$/, ""));
  const lines = panel[2].replace(/<\/pre>/g, "\n").replace(/<[^>]+>/g, "").split("\n").map((l) => l.trim().replace(/,$/, "")).filter(Boolean);
  assert.ok(lines.length >= 8);
  for (const l of lines) assert.ok(file.includes(l), `not in ${panel[1]}: ${l}`);
});

test("the suite card shows the newest offline suite run", () => {
  const runs = readdirSync("evidence/suite").filter((f) => /^offline-\d+\.json$/.test(f)).sort();
  const run = JSON.parse(readFileSync(`evidence/suite/${runs.at(-1)}`, "utf8"));
  assert.equal(run.passed, run.total);
  assert.equal(cardNumber("suite-n"), run.total);
  assert.equal(tweenTo("suite-n"), run.total);
  assert.match(tmpl, new RegExp(`<span class="per">/ ${run.total}</span>`));
});

// The animation turns the centring offset into pixels before the images load: a framed image without its size attributes then
// counts as 0 wide and the scene renders off centre (seen in a render, not in a preview).
test("every framed image carries its size", () => {
  const frames = [...tmpl.matchAll(/<div id="[\w-]+" class="frame [^"]*"[^>]*>.*?<img ([^>]*)>/g)].map((m) => m[1]);
  assert.ok(frames.length >= 15);
  for (const img of frames) assert.match(img, /width="\d+" height="\d+"/);
});

// The voice scenes: a real web test call, its recorded line, and what the server measured.
test("the voice scenes show the web test call as recorded, and say that no phone rang", () => {
  const ev = JSON.parse(readFileSync("evidence/voice/20261222-web-test.json", "utf8"));
  const clip = JSON.parse(readFileSync("evidence/voice/web-test-clip.json", "utf8"));
  const t = film.teks;
  assert.equal(ev.passed, true);
  assert.equal(t.panggil_e, "evidence/voice/20261222-web-test.json");
  const called = ev.steps.find((s) => s.step === "function_called");
  const seconds = Math.round((Date.parse(called.at) - Date.parse(ev.call.from)) / 1000);
  assert.match(t.panggil_l, new RegExp(`^${seconds} s into the call`));
  assert.match(t.panggil_l, /script/, "the request was opened by a script, not by a guest");
  assert.match(t.panggil_a, /Web test call/);
  assert.match(t.panggil_b, /recorded test voice/);
  assert.equal(t.panggil_s, clip.text);
  assert.ok(!script.baris.some((b) => b.sari.includes(clip.text)), "the manager's line is not the narrator's");
  assert.match(tmpl, /<audio id="bunyi-panggil"[^>]*src="work\/suara\/panggil\.mp3"/);
  const log = tmpl.match(/<div id="s-suara3"[\s\S]*?<img src="work\/ui\/([\w-]+)\.png"/)[1];
  assert.equal(log, "k-call-log");
  assert.match(script.baris.find((b) => b.id === "suara3").sari, /No phone has rung/);
});
