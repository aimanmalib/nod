"""Shorten an existing narration line to its first words, without generating new voice.

The video narration is cached per line in video/work/suara/<id>.mp3 + <id>.json (text, hash, character timings). When
only the end of a line has to go (the start is still true), this cuts the recorded audio between two words, keeps the
character timings of the words that remain, and writes them under a new line id. The hash is the voice tool's own
formula, so the video engine sees the new line as already voiced and calls no voice service for it.

Run: python3 scripts/video-trim-line.py <video dir> <source id> <new id> "<new text: a word-for-word start of the source>"
"""
import ast
import hashlib
import json
import os
import subprocess
import sys


def words(al):
    """Character timings → [(word, start, end, last character index)]."""
    out, cur, s, e, k = [], "", None, None, -1
    for i, (ch, a, b) in enumerate(zip(al["characters"], al["character_start_times_seconds"], al["character_end_times_seconds"])):
        if ch.isspace():
            if cur:
                out.append((cur, s, e, k))
            cur, s = "", None
            continue
        if s is None:
            s = a
        cur, e, k = cur + ch, b, i
    if cur:
        out.append((cur, s, e, k))
    return out


def voice_hash(text, voice):
    return hashlib.sha256((text + json.dumps(voice, sort_keys=True)).encode()).hexdigest()[:16]


def cut_point(al, new_text):
    """→ (cut second, characters kept). The new text must repeat the source's first words exactly."""
    ws, want = words(al), new_text.split()
    if not want or len(want) >= len(ws) or [w[0] for w in ws[: len(want)]] != want:
        raise SystemExit("new text is not a shorter word-for-word start of the source line")
    last, nxt = ws[len(want) - 1], ws[len(want)]
    return round((last[2] + nxt[1]) / 2, 3), last[3] + 1


def trimmed_alignment(al, keep):
    return {k: v[:keep] for k, v in al.items() if isinstance(v, list)}


def main(vd, src, new, new_text):
    sd = os.path.join(vd, "work", "suara")
    meta = json.load(open(os.path.join(sd, src + ".json")))
    al = meta["al"] if isinstance(meta["al"], dict) else ast.literal_eval(meta["al"])
    cut, keep = cut_point(al, new_text)
    voice = json.load(open(os.path.join(vd, "garis.json")))["video"]["suara"]
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", os.path.join(sd, src + ".mp3"), "-t", str(cut),
                    "-af", "afade=t=out:st=%.3f:d=0.03" % (cut - 0.03), "-c:a", "libmp3lame", "-b:a", "192k",
                    os.path.join(sd, new + ".mp3")], check=True)
    json.dump({"h": voice_hash(new_text, voice), "teks": new_text, "al": trimmed_alignment(al, keep), "dari": src},
              open(os.path.join(sd, new + ".json"), "w"), ensure_ascii=False)
    print("%s: %s cut at %.3f s (%d characters kept)" % (new, src, cut, keep))


if __name__ == "__main__":
    if len(sys.argv) != 5:
        sys.exit(__doc__)
    main(*sys.argv[1:])
