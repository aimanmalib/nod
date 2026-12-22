"""Cut the spoken part out of the voice-test clip for the video, without generating new voice.

The video plays the manager's recorded test line (demo/voice-test/vt-01.ogg, a stock text-to-speech voice) at the moment the call
screen shows it. This cuts the speech out by the seconds in the clip's record, raises it to the level of the narration, and
writes <video dir>/work/suara/<name>.mp3. It is a sound of the scene, not a narration line: its caption is in video/index.tmpl.

Run: python3 scripts/video-test-line.py <video dir> <name>
"""
import json
import os
import re
import subprocess
import sys

RECORD = "evidence/voice/web-test-clip.json"
PAD_S = 0.06  # kept on both sides of the speech, so no sound is clipped
GAIN_DB = 4  # the clip measures -21.3 LUFS, the narration lines about -17


def main(vd, name):
    rec = json.load(open(RECORD))
    start, end = map(float, re.match(r"([\d.]+) s to ([\d.]+) s", rec["audio"]["speech"]).groups())
    length = end - start + 2 * PAD_S
    out = os.path.join(vd, "work", "suara", name)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(start - PAD_S), "-i", rec["file"], "-t", "%.3f" % length,
                    "-af", "volume=%ddB" % GAIN_DB, "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "192k", out + ".mp3"], check=True)
    print("%s: %.2f s from %s" % (name, length, rec["file"]))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
