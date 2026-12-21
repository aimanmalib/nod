"""Crop the live-run WhatsApp frames into chat-pane images for the video (boxes in video/chat.json)."""
import json
import os
import sys

from PIL import Image, ImageOps


def main(frames, cfg_path="video/chat.json"):
    cfg = json.load(open(cfg_path))
    os.makedirs(cfg["out"], exist_ok=True)
    for c in cfg["crops"]:
        im = Image.open(os.path.join(frames, c["frame"])).convert("RGB").crop(tuple(c["box"]))
        k = c.get("scale", 1)  # 1x captures are enlarged so they stay sharp next to the 2x ones
        if k != 1:
            im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        if c.get("autocontrast"):  # a capture taken while the dialog was still fading in: stretch levels only
            im = ImageOps.autocontrast(im, cutoff=1)
        path = os.path.join(cfg["out"], c["name"] + ".png")
        im.save(path)
        print(path, im.size)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: python3 scripts/video-chat-crop.py <frames dir>")
    main(sys.argv[1])
