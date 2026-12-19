// npm run video:srt — writes video/demo.srt (and checks it) from the caption clips of the rendered composition video/index.html,
// so the subtitles match the burned-in captions word for word and second for second. The mp4 is not in git; the .srt is, and it
// sits next to video/demo.mp4 for players and for the YouTube caption upload.
import { readFileSync, writeFileSync } from "node:fs";
import { captionCues, toSrt } from "../src/video/captions.ts";

const at = (p) => new URL(`../${p}`, import.meta.url);
const html = readFileSync(at("video/index.html"), "utf8");
const total = Number(html.match(/data-composition-id="main"[^>]*data-duration="([0-9.]+)"/)?.[1]);
const cues = captionCues(html);
if (!cues.length) {
  console.error("no caption clips in video/index.html");
  process.exit(2);
}
const late = cues.filter((c) => Number.isFinite(total) && c.end > total + 0.01);
if (late.length) {
  console.error(`${late.length} caption(s) end after the video (${total} s)`);
  process.exit(2);
}
writeFileSync(at("video/demo.srt"), toSrt(cues));
console.log(`video/demo.srt: ${cues.length} cues, ${cues[0].start}–${cues.at(-1).end.toFixed(2)} s of ${total} s`);
