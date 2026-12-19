"""Crop the live-run WhatsApp frames into chat-pane images for the video (boxes in video/chat.json)."""
import json
import os
import sys

from PIL import Image


def main(frames, cfg_path="video/chat.json"):
    cfg = json.load(open(cfg_path))
    os.makedirs(cfg["out"], exist_ok=True)
    for c in cfg["crops"]:
        im = Image.open(os.path.join(frames, c["frame"])).convert("RGB").crop(tuple(c["box"]))
        path = os.path.join(cfg["out"], c["name"] + ".png")
        im.save(path)
        print(path, im.size)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: python3 scripts/video-chat-crop.py <frames dir>")
    main(sys.argv[1])
