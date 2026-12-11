from PIL import Image
import sys

def rgb_of(path):
    im = Image.open(path).convert("RGB")
    W, H = im.size
    im = im.resize((160, max(1, int(160 * H / W))))
    px = list(im.getdata())
    k = len(px)
    r = sum(p[0] for p in px) / k
    g = sum(p[1] for p in px) / k
    b = sum(p[2] for p in px) / k
    lum = sum(.299 * p[0] + .587 * p[1] + .114 * p[2] for p in px) / k
    return r, g, b, lum

for n in ["sky", "up", "front", "side"]:
    try:
        r, g, b, lum = rgb_of(f"D:/projects/jungle-cabin/shots/probe-{n}.png")
    except FileNotFoundError:
        print(n, "缺失")
        continue
    tag = "BLUE" if b > r + 10 else ("warm" if r > b + 8 else "neutral")
    print(f"{n:6s} rgb=({r:.0f},{g:.0f},{b:.0f})  luma={lum:.0f}   {tag}")