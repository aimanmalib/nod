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
  // An arrival is recorded under another name (20261223-alert-no-arrival.json is the try): then this line has to go.
  const arrived = readdirSync("evidence/live").some((f) => /manager-alert/.test(f));
  assert.equal(/alert to the manager did not arrive/.test(film.teks.had_b), !arrived);
  assert.doesNotMatch(tmpl, /purchase/);
  assert.ok(!script.baris.some((b) => /purchase/.test(b.sari)), "narration no longer claims what was not seen live");
});

test("the live-run card shows the newest run of the 20 messages, with what went wrong", () => {
  const read = (f) => JSON.parse(readFileSync(`evidence/live/${f}`, "utf8"));
  const name = readdirSync("evidence/live").filter((f) => /^\d{8}-rerun20\.json$/.test(f)).sort().at(-1);
  const t = film.teks;
  assert.ok(t.larian_e.startsWith(`${Number(name.slice(6, 8))} December: evidence/live/${name}`));
  const run = read(name);
  const out = read(name.replace(".json", "-outcomes.json")).totals.planned_escalations;
  const tamil = read(name.replace("rerun20", "tamil")).totals;
  const nums = (s) => s.match(/\d+/g).map(Number);
  assert.equal(cardNumber("larian-n"), run.functions_correct);
  assert.equal(tweenTo("larian-n"), run.functions_correct);
  assert.match(tmpl, new RegExp(`id="larian-n">\\d+</span><span class="per">/ ${run.sent}</span>`));
  assert.equal(run.escalations.reached_manager, run.escalations.planned);
  assert.equal(out.decided_in_time, out.planned);
  assert.deepEqual(nums(t.larian_a), [out.planned, 5]);
  assert.match(t.larian_a, /we played the manager/);
  assert.deepEqual(nums(t.larian_b), [tamil.answered_in_tamil, tamil.planned]);
  assert.equal(tamil.right_function_and_result, tamil.planned);
  const missed = run.messages.filter((m) => !m.correct);
  assert.equal(nums(t.larian_c)[0], missed.length);
  assert.deepEqual(missed.map((m) => [m.lang, m.expect_fn, ...m.called]), [["ms", "request_action", "answer_lookup"]]);
  assert.match(t.larian_c, /Malay checkout question.*lookup, not the request/);
  // The figure is on the card only: the recorded line says no number.
  assert.doesNotMatch(script.baris.find((b) => b.id === "larian4").sari, /\d|teen|twenty/);
});

test("the three stale frames of the fifth cut are gone", () => {
  assert.doesNotMatch(tmpl, /kipps-flow\.png/, "its picture says the flow cannot start");
  assert.ok(!script.baris.some((b) => /three of the five/.test(b.sari)));
  assert.doesNotMatch(tmpl, /k-call-log/, "the older call log is no longer shown");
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

// The voice scenes: the browser call of 23 December, its recorded sound, and what the server measured.
test("the voice scenes play the call that passed, and say who spoke and what was shortened", () => {
  const file = "evidence/voice/20261223-browser-call.json";
  const ev = JSON.parse(readFileSync(file, "utf8"));
  const clip = JSON.parse(readFileSync("evidence/voice/web-test-clip.json", "utf8"));
  const list = JSON.parse(readFileSync("video/panggilan.json", "utf8"));
  const t = film.teks;
  assert.ok(ev.passed && ev.decided_during_call && ev.ask.heard);
  assert.equal(t.panggil_e, file);
  const called = ev.steps.find((s) => s.step === "function_called");
  const seconds = Math.round((Date.parse(called.at) - Date.parse(ev.call.from)) / 1000);
  assert.match(t.panggil_l, new RegExp(`^${seconds} s into the call .* asked in the chat and was told`));
  assert.match(t.panggil_a, /^Browser call from the decision page/);
  assert.match(t.panggil_b, /recorded test voice/);
  assert.match(t.panggil_c, /Pauses .* shortened/);
  // Each caption is a line of the transcript, by the one who said it.
  const plain = (x) => x.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
  const said = (rows, who) => plain(rows.filter((r) => r.who === who).map((r) => r.text).join(" "));
  const lines = list.parts.flatMap((p) => p.lines.map((l) => ({ who: p.who, text: l.text })));
  for (const who of ["agent", "manager"]) assert.equal(said(lines, who), said(ev.transcript, who), who);
  assert.equal(lines.find((l) => l.who === "manager").text, clip.text);
  const shown = [...tmpl.matchAll(/<div id="cap-panggil-\d+"[^>]*data-start="([\d.]+)" data-duration="([\d.]+)"[^>]*><span>([^<]*)<\/span>/g)];
  const label = { agent: "Kipps voice agent", manager: "Manager (test voice)" };
  assert.deepEqual(shown.map((m) => m[3]), lines.map((l) => `${label[l.who]}: ${l.text}`));
  const sound = tmpl.match(/<audio id="bunyi-panggil"[^>]*src="work\/suara\/([\w-]+)\.mp3" data-start="([\d.]+)" data-duration="([\d.]+)"/);
  assert.equal(sound[1], list.out);
  const from = Number(sound[2]);
  for (const m of shown) assert.ok(Number(m[1]) >= from && Number(m[1]) + Number(m[2]) <= from + Number(sound[3]) + 0.01, m[3]);
  // «APPROVED» appears after the manager's line, not before it.
  const yes = Number(tmpl.match(/tl\.set\("#satuya-2",\{opacity:1\},([\d.]+)\)/)[1]);
  const manager = shown.find((m) => m[3].startsWith(label.manager));
  assert.ok(yes >= Number(manager[1]) + Number(manager[2]));
  assert.ok(!script.baris.some((b) => b.sari.includes(clip.text)), "the manager's line is not the narrator's");
  assert.match(script.baris.find((b) => b.id === "suara3").sari, /No phone has rung/);
});
