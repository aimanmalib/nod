import { describe, expect, it } from "vitest";
import { captionCues, toSrt } from "../../src/video/captions";

const clip = (start: string, length: string, inner: string) =>
  `<div id="cap-x" class="clip cap" data-start="${start}" data-duration="${length}" data-track-index="30">${inner}</div>`;

describe("video captions → .srt", () => {
  it("reads caption clips in time order and ignores scene clips", () => {
    const html = [
      `<div id="s-buka" class="clip scene dark" data-start="0" data-duration="13.81">`,
      clip("1.81", "1.11", "<span>Desk agent on Kipps,</span>"),
      clip("0.45", "1.35", "<span>A real WhatsApp chat</span>"),
      `</div>`,
    ].join("\n");
    expect(captionCues(html)).toEqual([
      { start: 0.45, end: 1.8, text: "A real WhatsApp chat" },
      { start: 1.81, end: 2.92, text: "Desk agent on Kipps," },
    ]);
  });

  it("decodes entities, flattens inner markup and skips empty or timeless clips", () => {
    const html = [
      clip("2", "1", "<span>Rooms &amp; <b>rules</b></span>"),
      clip("3", "0", "<span>zero length</span>"),
      clip("4", "1", "<span> </span>"),
      `<div class="clip cap" data-duration="1"><span>no start</span></div>`,
    ].join("");
    expect(captionCues(html)).toEqual([{ start: 2, end: 3, text: "Rooms & rules" }]);
  });

  it("writes numbered SubRip cues with comma milliseconds and hour rollover", () => {
    const srt = toSrt([
      { start: 0.45, end: 1.8, text: "One" },
      { start: 3661.5, end: 3662.004, text: "Two" },
    ]);
    expect(srt).toBe("1\n00:00:00,450 --> 00:00:01,800\nOne\n\n2\n01:01:01,500 --> 01:01:02,004\nTwo\n");
  });
});
