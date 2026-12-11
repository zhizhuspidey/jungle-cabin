# 客观质量检查：分区亮度/色相 + 直方图统计
import sys, json
from PIL import Image

def stats(im, box=None, label=""):
    r = im.crop(box) if box else im
    px = list(r.getdata())
    n = len(px)
    if not n: return None
    mr = sum(p[0] for p in px)/n
    mg = sum(p[1] for p in px)/n
    mb = sum(p[2] for p in px)/n
    luma = [0.299*p[0]+0.587*p[1]+0.114*p[2] for p in px]
    mean_l = sum(luma)/n
    dark = sum(1 for l in luma if l < 18)/n*100
    bright = sum(1 for l in luma if l > 205)/n*100
    std = (sum((l-mean_l)**2 for l in luma)/n)**0.5
    return dict(label=label, rgb=(round(mr),round(mg),round(mb)),
                luma=round(mean_l,1), std=round(std,1),
                dark_pct=round(dark,1), bright_pct=round(bright,1))

for name in ["day-clear","day-fog","night-clear","day-fp"]:
    try:
        im = Image.open(f"D:/projects/jungle-cabin/shots/{name}.png").convert("RGB")
    except Exception as e:
        print(name, "读取失败", e); continue
    W,H = im.size
    print(f"\n=== {name}  {W}x{H} ===")
    rows = [
        stats(im, (0,0,W,int(H*0.18)), "天空区 顶18%"),
        stats(im, (0,int(H*0.18),W,int(H*0.55)), "中景 18-55%"),
        stats(im, (0,int(H*0.55),W,int(H*0.92)), "地面 55-92%"),
        stats(im, None, "全画面"),
    ]
    for r in rows:
        # 判断天空是否偏蓝
        tag = ""
        if "天空" in r["label"]:
            R,G,B = r["rgb"]
            tag = "  →蓝" if B > R+12 and B > G+6 else ("  →灰/白" if abs(B-R) < 12 else "  →偏暖")
        print(f"{r['label']:14s} rgb={str(r['rgb']):16s} 亮度={r['luma']:5.1f} "
              f"对比={r['std']:5.1f} 死黑={r['dark_pct']:5.1f}% 过曝={r['bright_pct']:5.1f}%{tag}")