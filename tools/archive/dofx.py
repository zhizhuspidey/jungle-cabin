import json
from PIL import Image, ImageFilter

pts = json.load(open("D:/projects/jungle-cabin/shots/dofx-pts.json"))
W, H = pts["size"]
R = 70  # 裁切半径

def energy(im, cx, cy, r=R):
    x0, y0 = max(0, cx - r), max(0, cy - r)
    x1, y1 = min(im.width, cx + r), min(im.height, cy + r)
    box = im.crop((x0, y0, x1, y1)).convert("L")
    lap = box.filter(ImageFilter.FIND_EDGES)
    px = list(lap.getdata())
    return sum(px) / len(px)

on = Image.open("D:/projects/jungle-cabin/shots/dofx-on.png")
off = Image.open("D:/projects/jungle-cabin/shots/dofx-off.png")
base = Image.open("D:/projects/jungle-cabin/shots/dofx-off-base.png")

print("区域              关景深   开景深   变化")
for i, (x, y) in enumerate(pts["cards"]):
    a, b = energy(off, x, y), energy(on, x, y)
    print(f"前景叶片 {i+1}      {a:6.2f}   {b:6.2f}   {(b-a)/max(a,.001)*100:+6.1f}%")

x, y = pts["cabin"]
a, b = energy(off, x, y), energy(on, x, y)
print(f"小屋主体        {a:6.2f}   {b:6.2f}   {(b-a)/max(a,.001)*100:+6.1f}%")

# 同时验证两次「关景深」的噪声水平，作为基准
a, b = energy(off, *pts["cards"][0]), energy(base, *pts["cards"][0])
print(f"\n噪声基准（同一设置两次）: {(b-a)/max(a,.001)*100:+.1f}%")