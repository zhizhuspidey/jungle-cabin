from PIL import Image, ImageFilter
import statistics

def energy(im, box):
    r = im.crop(box).convert("L").filter(ImageFilter.FIND_EDGES)
    px = list(r.getdata())
    return sum(px) / len(px)

W, H = 1600, 900
regions = {
    "左下前景(大片)": (0, int(H*0.55), int(W*0.32), int(H*0.98)),
    "右下前景(大片)": (int(W*0.68), int(H*0.55), W, int(H*0.98)),
    "小屋主体":       (int(W*0.38), int(H*0.32), int(W*0.62), int(H*0.70)),
}

def avg(tag):
    out = {k: [] for k in regions}
    for i in range(3):
        im = Image.open(f"D:/projects/jungle-cabin/shots/multi-{tag}-{i}.png")
        for k, b in regions.items():
            out[k].append(energy(im, b))
    return {k: statistics.mean(v) for k, v in out.items()}

on = avg("on")
off = avg("off")

print("区域              关景深    开景深    变化")
for k in regions:
    a, b = off[k], on[k]
    print(f"{k:16s} {a:7.2f}  {b:7.2f}  {(b-a)/max(a,.001)*100:+6.1f}%")