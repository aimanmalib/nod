// The video's real WhatsApp and Kipps crops (video/chat.json) match the scenes that use them and keep the header out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const chat = JSON.parse(readFileSync("video/chat.json", "utf8"));
const tmpl = readFileSync("video/index.tmpl", "utf8");
const crops = new Set(chat.crops.map((c) => c.name));
const used = [...tmpl.matchAll(/work\/ui\/([\w-]+)\.png/g)].map((m) => m[1]).filter((n) => n.startsWith("wa-") || crops.has(n));

test("every chat image a scene shows has a crop, and every crop is shown", () => {
  const names = chat.crops.map((c) => c.name);
  assert.deepEqual([...new Set(used)].sort(), [...names].sort());
});

// Version 3 showed a black panel and failed replies: later runs had saved other captures under the same frame names.
test("each crop is pinned to the frame it was measured on, and stays inside it", () => {
  const byFrame = {};
  for (const c of chat.crops) {
    const [l, t, r, b] = c.box;
    assert.match(c.sha256 ?? "", /^[0-9a-f]{64}$/, `${c.name} names no frame hash`);
    assert.ok(l >= 0 && t >= 0 && r <= c.size[0] && b <= c.size[1], `${c.name} leaves its ${c.size.join("x")} frame`);
    byFrame[c.frame] ??= c.sha256;
    assert.equal(c.sha256, byFrame[c.frame], `${c.frame} has two hashes`);
  }
  const script = readFileSync("scripts/video-chat-crop.py", "utf8");
  assert.match(script, /found != c\["sha256"\]/);
});

test("no crop shows a reply that failed", () => {
  for (const c of chat.crops.filter((x) => x.name.startsWith("wa-"))) assert.doesNotMatch(c.shows, /fail|error|lr-15/i, c.name);
});

test("each crop is a box below the chat header row", () => {
  for (const c of chat.crops) {
    const [l, t, r, b] = c.box;
    assert.ok(Number.isInteger(l) && l >= 0 && r > l && b > t, c.name);
    // Second-run frames are full WhatsApp Web captures: the crop starts below the header that holds the bot number.
    // On the 23 December frames the blurred header ends at 64 px. Eleventh-try frames were captured as the chat pane or one dialog only, with numbers and links masked.
    assert.match(c.frame, /^(lr-\d\d|w3e11-[a-z]+|d2-[a-z]+|f3b-[a-z0-9-]+)\.png$/);
    if (c.frame.startsWith("lr-")) assert.ok(t >= 192, `${c.name} starts inside the header, which holds the bot number`);
    if (/^d2-(minta|berita)/.test(c.frame)) assert.ok(t >= 64 && l >= 526, `${c.name} shows the header or the tester's chat list`);
  }
});

// Seconds in which a real chat crop is the frame on top: from its scene start (or fade-in) to the next frame's fade-in.
const FADE = /tl\.fromTo\("#([\w-]+)",\{opacity:0\},\{opacity:1[^}]*\},([\d.]+)\)/g;
const fadeAt = Object.fromEntries([...tmpl.matchAll(FADE)].map((m) => [m[1], Number(m[2])]));
const runOf = (frame) => (frame.startsWith("lr-") ? "ulang" : "langsung");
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
      out.push({ from, to, run: runOf(chat.crops.find((c) => f.src.endsWith(`/${c.name}.png`)).frame) });
    });
  }
  return out;
};
const badges = (key) =>
  [...tmpl.matchAll(/<div id="([\w-]+)" class="clip tanda[^"]*" data-start="([\d.]+)" data-duration="([\d.]+)"[^>]*>\{\{(\w+)\}\}<\/div>/g)]
    .filter((m) => m[4] === key)
    .map((m) => [Number(m[2]), Number(m[2]) + Number(m[3])]);
const near = (a, b) => Math.abs(a - b) < 0.011;

test("each run's badge is up exactly while that run's chat is on screen", () => {
  const windows = chatWindows();
  assert.ok(windows.length >= 3);
  // Back-to-back crops of the same run count as one stretch of real chat.
  const stretches = (of) => windows.filter((w) => w.run === of).sort((x, y) => x.from - y.from).reduce((acc, w) => {
    const last = acc.at(-1);
    if (last && near(last[1], w.from)) last[1] = w.to;
    else acc.push([w.from, w.to]);
    return acc;
  }, []);
  const real = stretches("ulang");
  const shown = badges("ulang");
  assert.equal(shown.length, real.length);
  for (const [a, b] of real) assert.ok(shown.some(([s, e]) => near(s, a) && near(e, b)), `chat ${a}-${b} has no real-chat badge of its own`);
  // The live badge also covers that session's decision page, so it only has to cover its chat. Its date is the crops' date.
  const texts = JSON.parse(readFileSync("video/filem.json", "utf8")).teks;
  const live = chat.crops.filter((c) => c.name.startsWith("wa-") && runOf(c.frame) === "langsung");
  const dates = new Set(live.map((c) => c.shows.match(/\((\d+) Dec\)/)[1]));
  assert.deepEqual([...dates], [texts.langsung.match(/(\d+) December/)[1]]);
  const run = badges("langsung");
  for (const [a, b] of stretches("langsung")) assert.ok(run.some(([s, e]) => s <= a + 0.011 && e >= b - 0.011), `chat ${a}-${b} has no live badge`);
});

test("no demo-site replay shot shares a scene with a real chat, and the name card does not say 'real chat'", () => {
  for (const m of tmpl.matchAll(/<div id="s-[\w-]+" class="clip scene[^"]*"[^>]*>([\s\S]*?)(?=<div id="s-|<div id="tanda-)/g))
    if (/work\/ui\/wa-/.test(m[1])) assert.doesNotMatch(m[1], /work\/ui\/try-/);
  assert.doesNotMatch(tmpl, /class="halus">\{\{ulang\}\}/);
});

// The 21 Dec captures masked the decision link as a Malay placeholder, which a crop had to redraw; the 23 Dec ones blur it.
test("a crop showing a masked link is blurred, or redraws the mask in English inside the crop", () => {
  const MALAY = /\b(pautan|nombor|tautan|alamat|dipadam|sembunyi)\b/i;
  const withLink = chat.crops.filter((c) => /decision link/.test(c.shows));
  assert.ok(withLink.length >= 1);
  for (const c of withLink) assert.ok(c.blurred === "link" || (c.relabel ?? []).length >= 1, `${c.name} shows the masked link as captured`);
  for (const c of chat.crops) {
    for (const r of c.relabel ?? []) {
      assert.doesNotMatch(r.text, MALAY, c.name);
      assert.match(r.text, /^<link \/[a-z]\/>$/, c.name);
      const [l, t, rt, b] = r.box;
      assert.ok(l >= c.box[0] && t >= c.box[1] && r.line_end <= c.box[2] && b <= c.box[3], `${c.name} relabel lies outside the crop`);
    }
  }
});
