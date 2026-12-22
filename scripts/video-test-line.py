"""Cut the spoken part of the voice-test clip into a video line, without generating new voice.

The video plays the manager's recorded test line (demo/voice-test/vt-01.ogg, a stock text-to-speech voice) at the moment the call
screen shows it. This cuts the speech out by the seconds in the clip's record, raises it to the level of the narration, and
writes <video dir>/work/suara/<line id>.mp3 + .json, with the characters spread evenly over the speech
(its one caption is in video/index.tmpl).

Run: python3 scripts/video-test-line.py <video dir> <line id>
"""
import json
import os
import re
import subprocess
import sys

RECORD = "evidence/voice/web-test-clip.json"
PAD_S = 0.06  # kept on both sides of the speech, so no sound is clipped
GAIN_DB = 4  # the clip measures -21.3 LUFS, the narration lines about -17


def spread(text, start, end):
    step = (end - start) / len(text)
    return {"characters": list(text),
            "character_start_times_seconds": [round(start + i * step, 3) for i in range(len(text))],
            "character_end_times_seconds": [round(start + (i + 1) * step, 3) for i in range(len(text))]}


def main(vd, line_id):
    rec = json.load(open(RECORD))
    start, end = map(float, re.match(r"([\d.]+) s to ([\d.]+) s", rec["audio"]["speech"]).groups())
    length = end - start + 2 * PAD_S
    out = os.path.join(vd, "work", "suara", line_id)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(start - PAD_S), "-i", rec["file"], "-t", "%.3f" % length,
                    "-af", "volume=%ddB" % GAIN_DB, "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "192k", out + ".mp3"], check=True)
    json.dump({"teks": rec["text"], "al": spread(rec["text"], PAD_S, length - PAD_S), "dari": rec["file"]}, open(out + ".json", "w"))
    print("%s: %.2f s from %s" % (line_id, length, rec["file"]))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
