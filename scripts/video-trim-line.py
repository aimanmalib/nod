"""Shorten an existing narration line to one run of its words, without generating new voice.

The video narration is cached per line in video/work/suara/<id>.mp3 + <id>.json (text, hash, character timings). When
only part of a line is still true, this cuts the recorded audio between words, keeps the character timings of the words
that remain (counted from the new start), and writes them under a new line id. The hash is the voice tool's own
formula, so the video engine sees the new line as already voiced and calls no voice service for it.

Run: python3 scripts/video-trim-line.py <video dir> <source id> <new id> "<new text: words that follow each other in the source>"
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


def cut_points(al, new_text):
    """→ (start second, end second, first character, one past the last). The words must follow each other once in the source."""
    ws, want = words(al), new_text.split()
    n = len(want)
    at = [i for i in range(len(ws) - n + 1) if [w[0] for w in ws[i : i + n]] == want]
    if not want or n >= len(ws) or len(at) != 1:
        raise SystemExit("new text is not one shorter word-for-word run of the source line")
    i, j = at[0], at[0] + n
    start = round((ws[i - 1][2] + ws[i][1]) / 2, 3) if i else 0.0
    end = round((ws[j - 1][2] + ws[j][1]) / 2, 3) if j < len(ws) else round(ws[-1][2] + 0.2, 3)
    return start, end, (ws[i - 1][3] + 1 if i else 0), ws[j - 1][3] + 1


def trimmed_alignment(al, first, last, start):
    out = {k: v[first:last] for k, v in al.items() if isinstance(v, list)}
    return {k: [round(max(0.0, x - start), 3) for x in v] if k.endswith("_seconds") else v for k, v in out.items()}


def main(vd, src, new, new_text):
    sd = os.path.join(vd, "work", "suara")
    meta = json.load(open(os.path.join(sd, src + ".json")))
    al = meta["al"] if isinstance(meta["al"], dict) else ast.literal_eval(meta["al"])
    start, end, first, last = cut_points(al, new_text)
    length = end - start
    voice = json.load(open(os.path.join(vd, "garis.json")))["video"]["suara"]
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(start), "-i", os.path.join(sd, src + ".mp3"),
                    "-t", "%.3f" % length, "-af", "afade=t=in:d=0.02,afade=t=out:st=%.3f:d=0.03" % (length - 0.03), "-c:a", "libmp3lame", "-b:a", "192k",
                    os.path.join(sd, new + ".mp3")], check=True)
    json.dump({"h": voice_hash(new_text, voice), "teks": new_text, "al": trimmed_alignment(al, first, last, start), "dari": src},
              open(os.path.join(sd, new + ".json"), "w"), ensure_ascii=False)
    print("%s: %s from %.3f to %.3f s (%d characters kept)" % (new, src, start, end, last - first))


if __name__ == "__main__":
    if len(sys.argv) != 5:
        sys.exit(__doc__)
    main(*sys.argv[1:])
