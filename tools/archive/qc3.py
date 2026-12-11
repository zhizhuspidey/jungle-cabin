from PIL import Image

def box_stats(im, box, label):
    r = im.crop(box)
    px = list(r.getdata()); n = len(px)
    mr = sum(p[0] for p in px)/n; mg = sum(p[1] for p in px)/n; mb = sum(p[2] for p in px)/n
    luma = [0.299*p[0]+0.587*p[1]+0.114*p[2] for p in px]
    mean = sum(luma)/n
    dark = sum(1 for l in luma if l < 18)/n*100
    hi = sum(1 for l in luma if l > 205)/n*100
    print(f"  {label:16s} rgb=({mr:3.0f},{mg:3.0f},{mb:3.0f}) luma={mean:5.1f} 死黑={dark:4.1f}% 过曝={hi:4.1f}%")

for name in ["day-clear", "night-clear"]:
    im = Image.open(f"D:/projects/jungle-cabin/shots/{name}.png").convert("RGB")
    W, H = im.size
    print(f"\n=== {name} ===")
    # 小屋正面（门廊/墙/屋顶）
    box_stats(im, (int(W*0.40), int(H*0.34), int(W*0.62), int(H*0.72)), "小屋主体")
    box_stats(im, (int(W*0.40), int(H*0.30), int(W*0.63), int(H*0.40)), "屋顶")
    box_stats(im, (int(W*0.44), int(H*0.55), int(W*0.58), int(H*0.75)), "门廊")
    # 天空缺口（画面中上）
    box_stats(im, (int(W*0.20), int(H*0.02), int(W*0.42), int(H*0.16)), "天空(左)")
    # 前景叶
    box_stats(im, (int(W*0.05), int(H*0.55), int(W*0.30), int(H*0.95)), "前景叶")
    # 小径
    box_stats(im, (int(W*0.44), int(H*0.82), int(W*0.60), int(H*0.96)), "小径")