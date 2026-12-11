from PIL import Image, ImageChops

on = Image.open("D:/projects/jungle-cabin/shots/dof-on.png").convert("RGB")
off = Image.open("D:/projects/jungle-cabin/shots/dof-off.png").convert("RGB")
diff = ImageChops.difference(on, off).convert("L")
W, H = diff.size

rows = [
    ("上 1/3（天空/远景）", 0, 0, W, H // 3),
    ("中 1/3（小屋）",      0, H // 3, W, 2 * H // 3),
    ("下 1/3（前景地面）",  0, 2 * H // 3, W, H),
]
print("=== 景深改动区域分布（平均差异值 0-255）===")
for label, x0, y0, x1, y1 in rows:
    box = diff.crop((x0, y0, x1, y1))
    px = list(box.getdata())
    print(f"  {label:18s} {sum(px)/len(px):6.2f}   最大 {max(px)}")

# 最模糊的地方在哪
small = diff.resize((80, 45))
px = list(small.getdata())
worst = sorted(range(len(px)), key=lambda i: -px[i])[:6]
print("\n差异最大的 6 个位置（x%, y%）:")
for i in worst:
    print(f"  ({i % 80 * 1.25:.0f}%, {i // 80 * 2.2:.0f}%) 差值={px[i]}")