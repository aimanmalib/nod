// The video's real WhatsApp chat crops (video/chat.json) match the scenes that use them and keep the header out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const chat = JSON.parse(readFileSync("video/chat.json", "utf8"));
const tmpl = readFileSync("video/index.tmpl", "utf8");
const used = [...tmpl.matchAll(/work\/ui\/(wa-[a-z]+)\.png/g)].map((m) => m[1]);

test("every chat image a scene shows has a crop, and every crop is shown", () => {
  const names = chat.crops.map((c) => c.name);
  assert.deepEqual([...new Set(used)].sort(), [...names].sort());
});

test("each crop is a box below the chat header row", () => {
  for (const c of chat.crops) {
    const [l, t, r, b] = c.box;
    assert.ok(Number.isInteger(l) && l >= 0 && r > l && b > t, c.name);
    assert.ok(t >= 192, `${c.name} starts inside the header, which holds the bot number`);
    assert.match(c.frame, /^lr-\d\d\.png$/);
  }
});

// Seconds in which a real chat crop is the frame on top: from its scene start (or fade-in) to the next frame's fade-in.
const FADE = /tl\.fromTo\("#([\w-]+)",\{opacity:0\},\{opacity:1[^}]*\},([\d.]+)\)/g;
const fadeAt = Object.fromEntries([...tmpl.matchAll(FADE)].map((m) => [m[1], Number(m[2])]));
const chatWindows = () => {
  const out = [];
  for (const m of tmpl.matchAll(/<div id="s-[\w-]+" class="clip scene[^"]*" data-start="([\d.]+)" data-duration="([\d.]+)"[^>]*>([\s\S]*?)(?=<div id="s-|<div id="tanda-)/g)) {
    const [start, end] = [Number(m[1]), Number(m[1]) + Number(m[2])];
    const frames = [...m[3].matchAll(/<(?:div|img) id="([\w-]+)"[^>]*>(?:<div class="bar">[\s\S]*?<\/div>)?\s*(?:<img src="([^"]+)")?/g)]
      .map((f) => ({ id: f[1], src: f[2] ?? (f[0].match(/src="([^"]+)"/) || [])[1] ?? "" }))
      .filter((f) => f.src.includes("work/ui/"));
    frames.forEach((f, i) => {
      if (!/work\/ui\/wa-/.test(f.src)) return;
      const from = fadeAt[f.id] ?? start;
      const to = i + 1 < frames.length ? fadeAt[frames[i + 1].id] ?? end : end;
      out.push([from, to]);
    });
  }
  return out;
};
const badges = (key) =>
  [...tmpl.matchAll(/<div id="([\w-]+)" class="clip tanda[^"]*" data-start="([\d.]+)" data-duration="([\d.]+)"[^>]*>\{\{(\w+)\}\}<\/div>/g)]
    .filter((m) => m[4] === key)
    .map((m) => [Number(m[2]), Number(m[2]) + Number(m[3])]);
const near = (a, b) => Math.abs(a - b) < 0.011;

test("the real-chat badge is up exactly while a real chat crop is on screen", () => {
  const windows = chatWindows();
  assert.ok(windows.length >= 3);
  // Back-to-back windows (one crop after another) count as one stretch of real chat.
  const merged = windows.sort((x, y) => x[0] - y[0]).reduce((acc, w) => {
    const last = acc.at(-1);
    if (last && near(last[1], w[0])) last[1] = w[1];
    else acc.push([...w]);
    return acc;
  }, []);
  const real = badges("ulang");
  for (const [s, e] of real) assert.ok(merged.some(([a, b]) => s >= a - 0.011 && e <= b + 0.011), `badge ${s}-${e} outlasts the chat`);
  for (const [a, b] of merged) assert.ok(real.some(([s, e]) => near(s, a) && near(e, b)), `chat ${a}-${b} has no real-chat badge`);
});

test("the demo-site shots after the chat carry the replay badge, and the name card does not say 'real chat'", () => {
  assert.equal(badges("pentas").length, 1);
  assert.doesNotMatch(tmpl, /class="halus">\{\{ulang\}\}/);
});
