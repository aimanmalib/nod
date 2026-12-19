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
