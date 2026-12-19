// Captions of the demo video as a SubRip (.srt) file. The burned-in captions are clips in the video composition
// (video/index.html, `<div class="clip cap" data-start data-duration><span>text</span></div>`), so the cues here are the
// same words at the same seconds as the picture. Read-only: no render, no network.

export type Cue = { start: number; end: number; text: string };

const CAP = /<div\b[^>]*\bclass="clip cap"[^>]*>([\s\S]*?)<\/div>/g;
const ATTR = (name: string) => new RegExp(`\\bdata-${name}="([0-9.]+)"`);
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };

const plain = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e: string) => ENTITIES[e])
    .replace(/\s+/g, " ")
    .trim();

/** Caption cues in time order; a clip without a start, a length or words is skipped. */
export function captionCues(html: string): Cue[] {
  const cues: Cue[] = [];
  for (const m of html.matchAll(CAP)) {
    const open = m[0].slice(0, m[0].indexOf(">") + 1);
    const start = Number(open.match(ATTR("start"))?.[1]);
    const length = Number(open.match(ATTR("duration"))?.[1]);
    const text = plain(m[1]);
    if (!Number.isFinite(start) || !(length > 0) || !text) continue;
    cues.push({ start, end: start + length, text });
  }
  return cues.sort((a, b) => a.start - b.start);
}

const stamp = (s: number) => {
  const ms = Math.round(s * 1000);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor(ms / 60_000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

/** SubRip text: numbered cues, `HH:MM:SS,mmm --> HH:MM:SS,mmm`, blank line between cues. */
export function toSrt(cues: Cue[]): string {
  return cues.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join("\n");
}
