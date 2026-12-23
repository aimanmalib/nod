"""Build the sound of the voice scene from the recording of the browser call, without generating new voice.

video/panggilan.json lists the parts: seconds cut from the recording of the Kipps voice agent, and the manager's recorded test
line (evidence/voice/web-test-clip.json), which was the microphone of that call and is not in the recording. Parts are levelled
to the narration, joined with the gaps in the list, and written to <video dir>/work/suara/<out>.mp3. The caption times, counted
from the start of that file, are printed for video/index.tmpl. It is a sound of the scene, not a narration line.

Run: python3 scripts/video-call-audio.py <frames dir> <video dir>
"""
import hashlib
import json
import os
import re
import subprocess
import sys

LIST = "video/panggilan.json"
CLIP = "evidence/voice/web-test-clip.json"
PAD_S = 0.06  # kept on both sides of the manager's speech, so no sound is clipped


def clip_part():
    rec = json.load(open(CLIP))
    start, end = map(float, re.match(r"([\d.]+) s to ([\d.]+) s", rec["audio"]["speech"]).groups())
    return rec["file"], start - PAD_S, end + PAD_S


def loudness(path, start, end):
    log = subprocess.run(["ffmpeg", "-hide_banner", "-ss", str(start), "-t", "%.3f" % (end - start), "-i", path,
                          "-af", "ebur128", "-f", "null", "-"], check=True, capture_output=True, text=True).stderr
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", log)[-1])


def captions(parts):
    """-> (caption lines with their start and end second in the joined file, its length)."""
    out, t = [], 0.0
    for p in parts:
        t += p["gap"]
        ends = [x["at"] for x in p["lines"][1:]] + [p["to"]]
        for line, end in zip(p["lines"], ends):
            out.append({"who": p["who"], "text": line["text"], "start": round(t + line["at"] - p["from"], 2), "end": round(t + end - p["from"], 2)})
        t += p["to"] - p["from"]
    return out, round(t, 2)


def main(frames, video_dir):
    cfg = json.load(open(LIST))
    source = os.path.join(frames, cfg["source"])
    if hashlib.sha256(open(source, "rb").read()).hexdigest() != cfg["sha256"]:
        raise SystemExit("%s is not the recording the seconds were measured on" % source)
    clip, clip_from, clip_to = clip_part()
    parts = []
    for p in cfg["parts"]:
        if p["who"] == "manager":  # caption seconds of the clip count from its cut
            p = {**p, "file": clip, "from": 0, "to": round(clip_to - clip_from, 2), "cut": clip_from}
        else:
            p = {**p, "file": source, "cut": p["from"]}
        parts.append(p)
    args, chain = [], []
    for i, p in enumerate(parts):
        length = p["to"] - p["from"]
        args += ["-ss", "%.3f" % p["cut"], "-t", "%.3f" % length, "-i", p["file"]]
        gain = cfg["lufs"] - loudness(p["file"], p["cut"], p["cut"] + length)
        chain.append("[%d:a]aresample=44100,aformat=channel_layouts=mono,volume=%.1fdB,alimiter=limit=0.8:level=0,afade=t=in:d=0.02,"
                     "afade=t=out:st=%.3f:d=0.04,adelay=%d,asetpts=N/SR/TB[p%d]" % (i, gain, length - 0.04, round(p["gap"] * 1000), i))
    chain.append("%sconcat=n=%d:v=0:a=1[a]" % ("".join("[p%d]" % i for i in range(len(parts))), len(parts)))
    out = os.path.join(video_dir, "work", "suara", cfg["out"] + ".mp3")
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args, "-filter_complex", ";".join(chain), "-map", "[a]", "-c:a", "libmp3lame", "-b:a", "192k", out], check=True)
    lines, total = captions(parts)
    print(json.dumps({"file": out, "seconds": total, "lines": lines}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
