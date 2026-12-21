"""Crop the live-run WhatsApp frames into chat-pane images for the video (boxes in video/chat.json)."""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont, ImageOps

DEFAULT_FONT = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"


def relabel(im, r, font_path):
    """Redraw a masked span (box) with r["text"]; the rest of the line up to line_end slides left to close the gap."""
    x0, y0, x1, y1 = r["box"]
    end = r["line_end"]
    tail = im.crop((x1, y0, end, y1))
    bg = im.getpixel((x0 - 2, y0))
    d = ImageDraw.Draw(im)
    d.rectangle((x0, y0, end, y1 - 1), fill=bg)
    font = ImageFont.truetype(font_path, r["size"])
    colour = tuple(r["color"])
    d.text((x0, y0 + 1), r["text"], font=font, fill=colour)
    w = round(d.textlength(r["text"], font=font))
    if "underline" in r:
        d.line((x0, r["underline"], x0 + w, r["underline"]), fill=colour, width=1)
    im.paste(tail, (x0 + w + r.get("gap", 3), y0))
    return im


def main(frames, font_path=DEFAULT_FONT, cfg_path="video/chat.json"):
    cfg = json.load(open(cfg_path))
    os.makedirs(cfg["out"], exist_ok=True)
    for c in cfg["crops"]:
        im = Image.open(os.path.join(frames, c["frame"])).convert("RGB")
        for r in c.get("relabel", []):  # in source pixels, before the crop
            im = relabel(im, r, font_path)
        im = im.crop(tuple(c["box"]))
        k = c.get("scale", 1)  # 1x captures are enlarged so they stay sharp next to the 2x ones
        if k != 1:
            im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        if c.get("autocontrast"):  # a capture taken while the dialog was still fading in: stretch levels only
            im = ImageOps.autocontrast(im, cutoff=1)
        path = os.path.join(cfg["out"], c["name"] + ".png")
        im.save(path)
        print(path, im.size)


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        sys.exit("usage: python3 scripts/video-chat-crop.py <frames dir> [font.ttf]")
    main(*sys.argv[1:])
